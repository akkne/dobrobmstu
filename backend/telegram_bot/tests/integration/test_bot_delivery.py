import asyncio
from datetime import datetime, time
from pathlib import Path
from uuid import uuid4

import aiohttp
from aiohttp import web

from schedule_bot.commands import Commands
from schedule_bot.schedule import MOSCOW, ScheduleFile
from schedule_bot.telegram import Telegram

from .support import database


def test_commands_and_delivery_through_http(schedule: ScheduleFile, tmp_path: Path) -> None:
    asyncio.run(_scenario(schedule, tmp_path))


async def _scenario(schedule: ScheduleFile, tmp_path: Path) -> None:
    responses: list[dict[str, object]] = []
    updates = [
        {"update_id": index, "message": {"chat": {"type": "private", "id": 42}, "text": text}}
        for index, text in enumerate(
            ["/group ак1-11/6", "/time 45", "/para 5", "/tomorrow", "/lang en"], start=1
        )
    ]

    async def api(request: web.Request) -> web.Response:
        method = request.match_info["method"]
        payload = await request.json()
        if method == "getUpdates":
            return web.json_response({"ok": True, "result": updates})
        if method == "sendMessage":
            responses.append(payload)
        return web.json_response({"ok": True, "result": True})

    runner = web.AppRunner(web.Application())
    runner.app.router.add_post("/bot123:synthetic/{method}", api)
    await runner.setup()
    try:
        site = web.TCPSite(runner, "127.0.0.1", 0)
        await site.start()
        address = f"http://127.0.0.1:{runner.addresses[0][1]}"
        db = tmp_path / "state.sqlite3"
        now = datetime(2026, 12, 9, 20, 1, tzinfo=MOSCOW)

        def clock() -> datetime:
            return now

        async with (
            aiohttp.ClientSession() as session,
            database(db) as store,
        ):
            telegram = Telegram(session, "123:synthetic", address)
            await telegram.configure()
            commands = Commands(store, schedule, telegram, clock, time(20))
            for _, incoming in await telegram.poll(0):
                assert incoming
                await commands.handle(incoming)
            prefs = await store.get(42)
            assert prefs.group == "АК1-11/6"
            assert (prefs.first_minutes, prefs.next_minutes, prefs.language) == (45, 5, "en")
            assert (await store.get(43)).group is None
            assert "Расписание на завтра" in str(responses[-2]["text"])

            owner = uuid4()
            ticket, _ = await store.issue(owner)
            updates[:] = [
                {
                    "update_id": 6,
                    "message": {"chat": {"type": "private", "id": 42}, "text": "/start " + ticket},
                }
            ]
            _, message = (await telegram.poll(6))[0]
            assert message
            await commands.handle(message)
            assert await store.identity(42) == (owner, True)
            assert not await store.redeem(ticket, 43)
            other = uuid4()
            ticket, _ = await store.issue(other)
            assert not await store.redeem(ticket, 42)
            assert await store.linked(owner)
            await store.unlink(owner)
            assert await store.recipient(owner) is None
            assert not await store.linked(owner)
    finally:
        await runner.cleanup()
