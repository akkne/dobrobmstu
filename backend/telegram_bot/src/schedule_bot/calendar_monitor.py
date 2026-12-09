import asyncio
import logging
from collections import defaultdict
from collections.abc import Callable
from datetime import datetime, timedelta

import aiohttp

from .calendar_changes import change_text, compare_calendars, export_calendar, import_calendar
from .calendar_source import BmstuCalendar, CalendarWindow
from .change_delivery import deliver_changes
from .change_store import ChangeMessage, ChangeStore
from .commands import Messenger
from .preferences import Preferences, PreferencesStore
from .schedule import MOSCOW, GroupSchedule, ScheduleFile, ScheduleRule, group_key

logger = logging.getLogger(__name__)


class CalendarMonitor:
    def __init__(
        self,
        source: BmstuCalendar,
        schedule: ScheduleFile,
        store: ChangeStore,
        preferences: PreferencesStore,
        messenger: Messenger,
        clock: Callable[[], datetime],
    ) -> None:
        self.source = source
        self.schedule = schedule
        self.store = store
        self.preferences = preferences
        self.messenger = messenger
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
            last = await self.store.load(source_key)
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
            messages = [
                ChangeMessage(
                    user.chat_id, change_text(event, group.name, user.language), group.name
                )
                for event in events
                for user in recipients
            ]
            await self.store.record(
                source_key, export_calendar(current), messages, now + timedelta(days=1)
            )
            self._apply(group, current)

    async def run(self, interval_minutes: int) -> None:
        while True:
            await self.refresh(interval_minutes)
            delay = await deliver_changes(
                self.store, self.messenger, self.clock(), self.preferences
            )
            await asyncio.sleep(max(15, delay))
