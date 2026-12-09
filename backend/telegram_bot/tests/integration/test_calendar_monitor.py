import asyncio
import json
from dataclasses import replace
from datetime import date, datetime, time, timedelta
from pathlib import Path
from uuid import UUID

import aiohttp

from schedule_bot.calendar_monitor import CalendarMonitor
from schedule_bot.calendar_source import BmstuCalendar, CalendarWindow
from schedule_bot.events import Events
from schedule_bot.notifications import due_notices
from schedule_bot.preferences import Preferences
from schedule_bot.schedule import MOSCOW, Lesson, ScheduleFile, group_key
from schedule_bot.snapshots import Snapshots

from .support import Producer, database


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
        database(path) as prefs,
    ):
        publisher = Producer()
        source, state = Source(session), Snapshots(publisher)
        subscription = Preferences(42, group.name)
        await prefs.save(subscription)
        monitor = CalendarMonitor(source, schedule, state, prefs, Events(publisher), lambda: now)
        source.window = CalendarWindow(day, day, (lesson,))
        await monitor.refresh()
        assert not any(topic == "notifications.events.v1" for topic, _, _ in publisher.records)
        source.window = None
        await monitor.refresh()
        assert not any(topic == "notifications.events.v1" for topic, _, _ in publisher.records)
        source.window = CalendarWindow(day, day, (revised,))
        await monitor.refresh()
        await monitor.refresh()
        (event,) = [
            json.loads(value)
            for topic, _, value in publisher.records
            if topic == "notifications.events.v1"
        ]
        assert event["type"] == "scheduleChange"
        assert "Изменилась аудитория" in event["text"]
        updated = schedule.find(group.name)
        assert updated
        (notice,) = due_notices(updated, subscription, now, time(20))
        assert notice.lessons == (revised,)
