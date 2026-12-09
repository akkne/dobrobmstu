import asyncio
from dataclasses import replace
from datetime import date, datetime, time, timedelta
from pathlib import Path
from uuid import UUID

import aiohttp
import aiosqlite

from schedule_bot.calendar_monitor import CalendarMonitor
from schedule_bot.calendar_source import BmstuCalendar, CalendarWindow
from schedule_bot.change_delivery import deliver_changes
from schedule_bot.change_store import ChangeStore
from schedule_bot.notifications import due_notices
from schedule_bot.preferences import Preferences
from schedule_bot.schedule import MOSCOW, Lesson, ScheduleFile, group_key
from schedule_bot.store import SqliteStore
from schedule_bot.telegram import TelegramError


def test_calendar_update_replaces_reminders_and_ignores_outages(
    schedule: ScheduleFile, tmp_path: Path
) -> None:
    asyncio.run(_scenario(schedule, tmp_path))


async def _scenario(schedule: ScheduleFile, tmp_path: Path) -> None:
    class Source(BmstuCalendar):
        window: CalendarWindow | None

        async def read(self, group_id: UUID, today: date) -> CalendarWindow:
            assert group_id == UUID(int=1)
            if self.window is None:
                raise TimeoutError
            return self.window

    class Chat:
        def __init__(self) -> None:
            self.sent: list[str] = []
            self.unavailable = True

        async def send(self, chat_id: int, text: str, *, prompt: bool = False) -> None:
            assert chat_id == 42
            if self.unavailable:
                raise TelegramError(429, 45)
            self.sent.append(text)

    now = datetime(2026, 12, 10, 10, 5, tzinfo=MOSCOW)
    group = schedule.find("АК1-11/6")
    assert group
    schedule.groups[group_key(group.name)] = replace(group, source_id=UUID(int=1))
    day = now.date()
    lesson = Lesson(
        "Физика", now + timedelta(minutes=30), now + timedelta(minutes=90), "Лекция", "ГУК, 201", ()
    )
    revised = replace(lesson, location="СМК, 101")
    path = tmp_path / "monitor.sqlite3"
    async with (
        aiohttp.ClientSession() as session,
        aiosqlite.connect(path, isolation_level=None) as prefs_connection,
        aiosqlite.connect(path, isolation_level=None) as change_connection,
    ):
        source, chat = Source(session), Chat()
        prefs, state = SqliteStore(prefs_connection), ChangeStore(change_connection)
        await prefs.initialize()
        await state.initialize()
        subscription = Preferences(42, group.name)
        await prefs.save(subscription)
        monitor = CalendarMonitor(source, schedule, state, prefs, chat, lambda: now)
        source.window = CalendarWindow(day, day, (lesson,))
        await monitor.refresh()
        assert not await state.pending()
        source.window = None
        await monitor.refresh()
        assert not await state.pending()
        source.window = CalendarWindow(day, day, (revised,))
        await monitor.refresh()
        await monitor.refresh()
        assert len(await state.pending()) == 1
        assert await deliver_changes(state, chat, now, prefs) == 45
        assert len(await state.pending()) == 1
        chat.unavailable = False
        await deliver_changes(state, chat, now, prefs)
        assert not await state.pending()
        assert len(chat.sent) == 1 and "Изменилась аудитория" in chat.sent[0]
        updated = schedule.find(group.name)
        assert updated
        (notice,) = due_notices(updated, subscription, now, time(20))
        assert notice.lessons == (revised,)
