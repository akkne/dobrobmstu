import asyncio
from datetime import datetime, time
from pathlib import Path

import aiohttp
import aiosqlite
from aiohttp import web

from schedule_bot.commands import Commands
from schedule_bot.grades_api import CHANGES_PATH, LINK_PATH, create_app
from schedule_bot.schedule import MOSCOW, ScheduleFile
from schedule_bot.store import SqliteStore
from schedule_bot.telegram import IncomingMessage


def test_grade_link_binds_one_recipient_and_deduplicates(tmp_path: Path) -> None:
    asyncio.run(_scenario(tmp_path))


async def _scenario(tmp_path: Path) -> None:
    async with aiosqlite.connect(tmp_path / "bot.sqlite3", isolation_level=None) as conn:
        store = SqliteStore(conn)
        await store.initialize()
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
        runner = web.AppRunner(create_app(store, clock))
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
                (alert,) = await store.pending_grades(now)
                assert alert.chat_id == 42
                assert alert.message == event["text"]
                await store.finish_grade(alert.event_id)
                assert not await store.pending_grades(now)
                await commands.handle(IncomingMessage(42, "/grades off"))
                async with session.post(
                    base + CHANGES_PATH, json=event, headers=headers
                ) as response:
                    assert response.status == 401
        finally:
            await runner.cleanup()
