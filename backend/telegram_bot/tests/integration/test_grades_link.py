import asyncio
import json
from datetime import datetime, time
from pathlib import Path

import aiohttp
from aiohttp import web

from schedule_bot.commands import Commands
from schedule_bot.events import Events
from schedule_bot.grades_api import CHANGES_PATH, LINK_PATH, create_app
from schedule_bot.schedule import MOSCOW, ScheduleFile
from schedule_bot.telegram import IncomingMessage

from .support import Producer, database


def test_grade_link_binds_one_recipient_and_deduplicates(tmp_path: Path) -> None:
    asyncio.run(_scenario(tmp_path))


async def _scenario(tmp_path: Path) -> None:
    async with database(tmp_path / "bot.sqlite3") as store:
        publisher = Producer()
        now = datetime(2026, 12, 9, 20, 0, tzinfo=MOSCOW)

        def clock() -> datetime:
            return now

        class Chat:
            def __init__(self) -> None:
                self.reply = ""

            async def send(self, chat_id: int, text: str, *, prompt: bool = False) -> None:
                assert chat_id == 42
                self.reply = text

        chat = Chat()
        commands = Commands(store, ScheduleFile(tmp_path / "unused.json"), chat, clock, time(20))
        await commands.handle(IncomingMessage(42, "/grades"))
        token = chat.reply.splitlines()[1]
        headers = {"Authorization": f"Bearer {token}"}
        runner = web.AppRunner(create_app(store, clock, Events(publisher)))
        await runner.setup()
        try:
            site = web.TCPSite(runner, "127.0.0.1", 0)
            await site.start()
            base = f"http://127.0.0.1:{runner.addresses[0][1]}"
            async with aiohttp.ClientSession() as session:
                async with session.get(base + LINK_PATH) as response:
                    assert response.status == 401
                async with session.get(base + LINK_PATH, headers=headers) as response:
                    assert response.status == 200
                    assert await response.json() == {"chat_id": 42, "language": "ru"}
                event = {
                    "event_id": "d" * 64,
                    "chat_id": 900,
                    "text": "Алгебра · Модуль 1\n10 → 14",
                }
                for _ in range(2):
                    async with session.post(
                        base + CHANGES_PATH, json=event, headers=headers
                    ) as response:
                        assert response.status == 204
                records = [json.loads(value) for _, _, value in publisher.records]
                assert len(records) == 2
                assert records[0]["eventId"] == records[1]["eventId"]
                assert records[0]["recipientId"] == str((await store.identity(42))[0])
                assert records[0]["text"] == event["text"]
                await commands.handle(IncomingMessage(42, "/grades off"))
                async with session.post(
                    base + CHANGES_PATH, json=event, headers=headers
                ) as response:
                    assert response.status == 401
        finally:
            await runner.cleanup()
