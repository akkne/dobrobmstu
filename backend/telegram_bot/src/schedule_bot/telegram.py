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
    locale: str = ""
    reply_prompt: str = ""
    callback_id: str | None = None


def _incoming(update: dict[str, Any], bot_id: int) -> IncomingMessage | None:
    callback = update.get("callback_query")
    if isinstance(callback, dict):
        message = callback.get("message")
        sender, text, callback_id = callback.get("from"), callback.get("data"), callback.get("id")
        if not isinstance(callback_id, str):
            return None
    else:
        message = update.get("message")
        if not isinstance(message, dict):
            return None
        sender, text, callback_id = message.get("from"), message.get("text"), None
    if not isinstance(message, dict):
        return None
    chat = message.get("chat")
    if (
        not isinstance(chat, dict)
        or chat.get("type") != "private"
        or type(chat.get("id")) is not int
        or chat["id"] <= 0
        or not isinstance(sender, dict)
        or sender.get("id") != chat["id"]
        or sender.get("is_bot") is True
        or not isinstance(text, str)
    ):
        return None

    prompt = ""
    reply = message.get("reply_to_message") if callback_id is None else None
    if isinstance(reply, dict):
        author = reply.get("from")
        if isinstance(author, dict) and author.get("id") == bot_id:
            candidate = reply.get("text")
            if isinstance(candidate, str):
                prompt = candidate
    locale = sender.get("language_code", "")
    return IncomingMessage(
        chat["id"], text, locale if isinstance(locale, str) else "", prompt, callback_id
    )


class Telegram:
    def __init__(self, session: aiohttp.ClientSession, token: str, api_base: str) -> None:
        self.session = session
        self.base = f"{api_base}/bot{token}"
        self.bot_id = 0

    async def call(self, method: str, payload: dict[str, object]) -> Any:
        try:
            async with self.session.post(
                f"{self.base}/{method}", json=payload, allow_redirects=False
            ) as response:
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
        profile = await self.call("getMe", {})
        if (
            not isinstance(profile, dict)
            or type(profile.get("id")) is not int
            or profile["id"] <= 0
        ):
            raise TelegramError(502)
        self.bot_id = profile["id"]
        for language in ("", "ru", "en"):
            commands = [
                {"command": name, "description": descriptions[language == "en"]}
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
            (update["update_id"], _incoming(update, self.bot_id))
            for update in updates
            if isinstance(update, dict) and type(update.get("update_id")) is int
        ]

    async def send(
        self, chat_id: int, text: str, *, prompt: bool = False, keyboard: Keyboard | None = None
    ) -> None:
        payload: dict[str, object] = {
            "chat_id": chat_id,
            "text": text,
            "protect_content": True,
        }
        if prompt:
            payload["reply_markup"] = {"force_reply": True}
        elif keyboard is not None:
            payload["reply_markup"] = {
                "inline_keyboard": [
                    [
                        {
                            "text": button.text,
                            "url" if button.is_url else "callback_data": button.data,
                        }
                        for button in row
                    ]
                    for row in keyboard
                ]
            }
        await self.call("sendMessage", payload)

    async def answer_callback(self, callback_id: str) -> None:
        await self.call("answerCallbackQuery", {"callback_query_id": callback_id})


async def retry_delay(error: TelegramError, seconds: int) -> int:
    logger.warning("Telegram API returned %d, retrying", error.status)
    await asyncio.sleep(max(seconds, error.delay))
    return min(seconds * 2, 60)
