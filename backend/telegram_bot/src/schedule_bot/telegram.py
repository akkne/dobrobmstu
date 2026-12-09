import asyncio
import logging
from dataclasses import dataclass
from typing import Any

import aiohttp

from .messages import COMMANDS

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


def _incoming(update: dict[str, Any]) -> IncomingMessage | None:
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
    return IncomingMessage(chat["id"], text, prompt if isinstance(prompt, str) else "")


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
            "getUpdates", {"offset": offset, "timeout": 25, "allowed_updates": ["message"]}
        )
        if not isinstance(updates, list):
            raise TelegramError(502)
        return [
            (update["update_id"], _incoming(update))
            for update in updates
            if isinstance(update, dict) and type(update.get("update_id")) is int
        ]

    async def send(self, chat_id: int, text: str, *, prompt: bool = False) -> None:
        payload: dict[str, object] = {"chat_id": chat_id, "text": text}
        if prompt:
            payload["reply_markup"] = {"force_reply": True}
        await self.call("sendMessage", payload)


async def retry_delay(error: TelegramError, seconds: int) -> int:
    logger.warning("Telegram API returned %d, retrying", error.status)
    await asyncio.sleep(max(seconds, error.delay))
    return min(seconds * 2, 60)
