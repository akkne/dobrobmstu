import asyncio
import logging
from dataclasses import dataclass
from typing import Any

import aiohttp

from .messages import COMMANDS, Keyboard

logger = logging.getLogger(__name__)


class TelegramError(Exception):
    def __init__(self, status: int, delay: int = 0) -> None:
        super().__init__(f"Telegram API error {status}")
        self.status = status
        self.delay = delay

    @property
    def retryable(self) -> bool:
        return self.status == 429 or self.status >= 500


@dataclass(frozen=True)
class IncomingMessage:
    chat_id: int
    text: str
    reply_prompt: str = ""
    callback_id: str | None = None
    message_id: int | None = None


def _incoming(update: dict[str, Any]) -> IncomingMessage | None:
    callback = update.get("callback_query")
    if isinstance(callback, dict):
        message = callback.get("message")
        chat = message.get("chat") if isinstance(message, dict) else None
        data, callback_id = callback.get("data"), callback.get("id")
        message_id = message.get("message_id") if isinstance(message, dict) else None
        if (
            not isinstance(chat, dict)
            or chat.get("type") != "private"
            or type(chat.get("id")) is not int
            or chat["id"] <= 0
            or not isinstance(data, str)
            or not isinstance(callback_id, str)
            or type(message_id) is not int
        ):
            return None
        return IncomingMessage(chat["id"], data, callback_id=callback_id, message_id=message_id)

    message = update.get("message")
    if not isinstance(message, dict):
        return None
    chat = message.get("chat")
    text = message.get("text")
    if (
        not isinstance(chat, dict)
        or chat.get("type") != "private"
        or type(chat.get("id")) is not int
        or chat["id"] <= 0
        or not isinstance(text, str)
    ):
        return None
    reply = message.get("reply_to_message") or {}
    sender = reply.get("from") or {}
    prompt = reply.get("text", "") if sender.get("is_bot") else ""
    message_id = message.get("message_id")
    return IncomingMessage(
        chat["id"],
        text,
        prompt if isinstance(prompt, str) else "",
        message_id=message_id if type(message_id) is int else None,
    )


class Telegram:
    def __init__(self, session: aiohttp.ClientSession, token: str, api_base: str) -> None:
        self.session = session
        self.base = f"{api_base.rstrip('/')}/bot{token}"

    async def call(self, method: str, payload: dict[str, object]) -> Any:
        try:
            async with self.session.post(f"{self.base}/{method}", json=payload) as response:
                status = response.status
                try:
                    body = await response.json(content_type=None)
                except (ValueError, UnicodeError):
                    raise TelegramError(status if status >= 400 else 502) from None
        except (aiohttp.ClientError, TimeoutError):
            raise TelegramError(503) from None
        if not isinstance(body, dict):
            raise TelegramError(status if status >= 400 else 502)
        if body.get("ok") is True and "result" in body:
            return body["result"]
        parameters = body.get("parameters") or {}
        delay = parameters.get("retry_after", 0) if isinstance(parameters, dict) else 0
        code = body.get("error_code", status if status >= 400 else 502)
        raise TelegramError(
            code if isinstance(code, int) else 502, delay if isinstance(delay, int) else 0
        )

    async def configure(self) -> None:
        for index, language in enumerate(("", "en")):
            commands = [
                {"command": name, "description": descriptions[index]}
                for name, descriptions in COMMANDS.items()
            ]
            await self.call("setMyCommands", {"commands": commands, "language_code": language})

    async def poll(self, offset: int) -> list[tuple[int, IncomingMessage | None]]:
        updates = await self.call(
            "getUpdates",
            {"offset": offset, "timeout": 25, "allowed_updates": ["message", "callback_query"]},
        )
        if not isinstance(updates, list):
            raise TelegramError(502)
        return [
            (update["update_id"], _incoming(update))
            for update in updates
            if isinstance(update, dict) and type(update.get("update_id")) is int
        ]

    async def send(
        self,
        chat_id: int,
        text: str,
        *,
        prompt: bool = False,
        keyboard: Keyboard | None = None,
        parse_mode: str | None = None,
    ) -> None:
        payload: dict[str, object] = {"chat_id": chat_id, "text": text}
        if parse_mode is not None:
            payload["parse_mode"] = parse_mode
        if prompt:
            payload["reply_markup"] = {"force_reply": True}
        elif keyboard is not None:
            payload["reply_markup"] = {"inline_keyboard": self._keyboard(keyboard)}
        await self.call("sendMessage", payload)

    async def edit(self, chat_id: int, message_id: int, text: str, keyboard: Keyboard) -> None:
        await self.call(
            "editMessageText",
            {
                "chat_id": chat_id,
                "message_id": message_id,
                "text": text,
                "reply_markup": {"inline_keyboard": self._keyboard(keyboard)},
            },
        )

    async def answer_callback(self, callback_id: str) -> None:
        await self.call("answerCallbackQuery", {"callback_query_id": callback_id})

    @staticmethod
    def _keyboard(buttons: Keyboard) -> list[list[dict[str, str]]]:
        rows: list[list[dict[str, str]]] = []
        for row in buttons:
            serialized = []
            for button in row:
                if len(button) == 2:
                    label, data = button
                    serialized.append({"text": label, "callback_data": data})
                else:
                    label, data, style = button
                    serialized.append({"text": label, "callback_data": data, "style": style})
            rows.append(serialized)
        return rows


async def retry_delay(error: TelegramError, seconds: int) -> int:
    logger.warning("Telegram API returned %d, retrying", error.status)
    await asyncio.sleep(max(seconds, error.delay))
    return min(seconds * 2, 60)
