import asyncio
import logging
from collections.abc import Callable
from datetime import datetime, time
from typing import Protocol

from .commands import Messenger
from .messages import render, unsubscribe_keyboard
from .notifications import Delivery, due_notices
from .preferences import PreferencesStore
from .schedule import ScheduleFile
from .telegram import TelegramError

logger = logging.getLogger(__name__)


class Publisher(Protocol):
    async def publish(self, key: bytes) -> None: ...


class DeliveryStore(PreferencesStore, Protocol):
    async def finished(self, key: str, part: int) -> bool: ...

    async def mark_finished(self, key: str, part: int, expires_at: datetime) -> None: ...

    async def prune(self, now: datetime) -> None: ...


class Deliveries:
    def __init__(
        self,
        store: DeliveryStore,
        schedule: ScheduleFile,
        messenger: Messenger,
        clock: Callable[[], datetime],
        digest_time: time,
    ) -> None:
        self.store = store
        self.schedule = schedule
        self.messenger = messenger
        self.clock = clock
        self.digest_time = digest_time
        self._queued: dict[str, datetime] = {}

    async def publish_due(self, publisher: Publisher) -> None:
        now = self.clock()
        self._queued = {key: expiry for key, expiry in self._queued.items() if expiry > now}
        for preferences in await self.store.subscribers():
            group = self.schedule.find(preferences.group or "")
            if group is None:
                continue
            for notice in due_notices(group, preferences, now, self.digest_time):
                key = notice.key(preferences)
                if key not in self._queued:
                    await publisher.publish(key.encode())
                    self._queued[key] = notice.expires_at

    async def deliver(self, encoded: bytes | None) -> None:
        try:
            job = Delivery.from_key(encoded)
        except (ValueError, UnicodeError):
            logger.warning("Skipped malformed Telegram delivery record")
            return
        assert encoded is not None
        key = encoded.decode()
        part = 0
        delay = 1
        while True:
            preferences = await self.store.get(job.chat_id)
            group = self.schedule.find(job.group)
            if preferences.group != job.group or group is None:
                return
            now = self.clock()
            notice = next(
                (
                    candidate
                    for candidate in due_notices(group, preferences, now, self.digest_time)
                    if candidate.kind == job.kind
                    and candidate.day == job.day
                    and candidate.slot == job.slot
                ),
                None,
            )
            if notice is None:
                # A changed lead time can make the same notice eligible again later.
                self._queued.pop(key, None)
                return
            pages = render(notice, group.name, preferences.language)
            if part >= len(pages):
                return
            if not await self.store.finished(key, part):
                try:
                    if notice.kind == "digest":
                        keyboard = (
                            unsubscribe_keyboard(group.name, preferences.language)
                            if part == len(pages) - 1
                            else None
                        )
                        await self.messenger.send(
                            job.chat_id,
                            pages[part],
                            keyboard=keyboard,
                            parse_mode="HTML",
                        )
                    else:
                        await self.messenger.send(job.chat_id, pages[part])
                except TelegramError as error:
                    if error.status in {401, 404, 409}:
                        raise
                    if error.retryable:
                        wait = max(delay, error.delay)
                        if wait >= (notice.expires_at - now).total_seconds():
                            return
                        logger.warning("Telegram delivery retry: %s (%d)", job.kind, error.status)
                        await asyncio.sleep(wait)
                        delay = min(delay * 2, 60)
                        continue
                    logger.warning("Telegram delivery rejected: %s (%d)", job.kind, error.status)
                await self.store.mark_finished(key, part, notice.expires_at)
            delay = 1
            part += 1
