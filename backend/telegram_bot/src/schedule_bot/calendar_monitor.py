import asyncio
import logging
from collections import defaultdict
from collections.abc import Callable
from datetime import datetime, timedelta

import aiohttp

from .calendar_changes import change_text, compare_calendars, export_calendar, import_calendar
from .calendar_source import BmstuCalendar, CalendarWindow
from .events import Events
from .preferences import Preferences
from .schedule import MOSCOW, GroupSchedule, ScheduleFile, ScheduleRule, group_key
from .snapshots import Snapshots
from .users import Users

logger = logging.getLogger(__name__)


class CalendarMonitor:
    def __init__(
        self,
        source: BmstuCalendar,
        schedule: ScheduleFile,
        store: Snapshots,
        preferences: Users,
        events: Events,
        clock: Callable[[], datetime],
    ) -> None:
        self.source = source
        self.schedule = schedule
        self.store = store
        self.preferences = preferences
        self.events = events
        self.clock = clock
        self._refresh_at: dict[str, float] = {}

    def _apply(self, group: GroupSchedule, window: CalendarWindow) -> None:
        self.schedule.live[group_key(group.name)] = GroupSchedule(
            group.name,
            tuple(ScheduleRule(lesson, lesson.starts_at.date(), 0) for lesson in window.lessons),
            window.first_day,
            window.last_day,
            group.source_id,
        )

    async def refresh(self, interval_minutes: int = 0) -> None:
        by_group: dict[str, list[Preferences]] = defaultdict(list)
        for recipient in await self.preferences.subscribers():
            if recipient.group:
                by_group[group_key(recipient.group)].append(recipient)
        for key in list(self.schedule.live):
            if key not in by_group:
                del self.schedule.live[key]
        self._refresh_at = {key: when for key, when in self._refresh_at.items() if key in by_group}
        loop = asyncio.get_running_loop()
        for key, recipients in by_group.items():
            group = self.schedule.groups.get(key)
            if (
                group is None
                or group.source_id is None
                or loop.time() < self._refresh_at.get(key, 0)
            ):
                continue
            self._refresh_at[key] = loop.time() + interval_minutes * 60
            now = self.clock()
            today = now.astimezone(MOSCOW).date()
            source_key = str(group.source_id)
            revision, last = self.store.values.get(source_key, (0, ""))
            baseline = import_calendar(last) if last else None
            if (
                baseline is not None
                and key not in self.schedule.live
                and today <= baseline.last_day
            ):
                self._apply(group, baseline)
            try:
                current = await self.source.read(group.source_id, today)
            except (aiohttp.ClientError, TimeoutError, ValueError, TypeError, KeyError) as error:
                logger.warning(
                    "Calendar update failed for %s: %s", group.name, type(error).__name__
                )
                continue
            events = compare_calendars(baseline, current, now) if baseline else []
            snapshot = export_calendar(current)
            if snapshot != last:
                active_slots = {lesson.starts_at for lesson in current.lessons}
                for index, event in enumerate(events):
                    for user in recipients:
                        identity, _ = await self.preferences.identity(user.chat_id)
                        when = (
                            min(event.previous.starts_at, event.updated.starts_at)
                            if event.updated
                            else event.previous.starts_at
                        )
                        await self.events.publish(
                            identity,
                            f"calendar/{source_key}/{revision + 1}/{index}/{event.previous.starts_at.isoformat()}",
                            "scheduleChange",
                            change_text(event, group.name, user.language),
                            max(now, when) + timedelta(days=1),
                            group=group.name,
                            scheduled=when,
                            removed_start=event.previous.starts_at
                            if event.previous.starts_at not in active_slots
                            else None,
                        )
                await self.store.save(source_key, revision + 1, snapshot)
            self._apply(group, current)

    async def run(self, interval_minutes: int) -> None:
        while True:
            await self.refresh(interval_minutes)
            await asyncio.sleep(15)
