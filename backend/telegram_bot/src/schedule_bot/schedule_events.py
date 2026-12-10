import asyncio
import logging
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import datetime, time, timedelta
from uuid import UUID

from .events import Events
from .messages import MOSCOW, day_start, lesson_line, split_text, timetable
from .portal import Identity, Lesson, Portal, PortalError

logger = logging.getLogger(__name__)
SOURCE_PREFIX = "planner:"
POLL_SECONDS = 120


@dataclass(frozen=True)
class ScheduleNotice:
    kind: str
    scheduled: datetime
    expires: datetime
    source: str
    text: str


def notices(
    lessons: list[Lesson], identity: Identity, now: datetime, digest_time: time
) -> Iterator[ScheduleNotice]:
    today = now.astimezone(MOSCOW).date()
    for item in lessons:
        expires = item.startsAt + timedelta(minutes=1)
        if expires > now:
            text = f"🔔 {lesson_line(item, identity.language)}"
            yield ScheduleNotice(
                "classStart", item.startsAt, expires, f"{SOURCE_PREFIX}lesson:{item.id}", text
            )
    for days in (1, 2):
        day = today + timedelta(days=days)
        start = day_start(day)
        previous_evening = datetime.combine(day - timedelta(days=1), digest_time, MOSCOW)
        if not previous_evening - timedelta(days=1) <= now < start:
            continue
        items = [item for item in lessons if item.startsAt.astimezone(MOSCOW).date() == day]
        for page, text in enumerate(split_text(timetable(day, items, identity.language))):
            yield ScheduleNotice(
                "digest", previous_evening, start, f"{SOURCE_PREFIX}digest:{day}:{page}", text
            )


async def publish_schedule(
    portal: Portal, events: Events, clock: Callable[[], datetime], digest_time: time
) -> None:
    published: dict[tuple[UUID, str], tuple[datetime, str]] = {}
    while True:
        now = clock()
        today = now.astimezone(MOSCOW).date()
        start, end = day_start(today), day_start(today + timedelta(days=3))
        published = {key: value for key, value in published.items() if value[0] > now}
        try:
            async for recipient in portal.recipients():
                try:
                    identity = await portal.resolve(recipient)
                    if identity is None:
                        continue
                    for group in await portal.groups(identity):
                        lessons = await portal.lessons(identity, group, start, end)
                        for notice in notices(lessons, identity, now, digest_time):
                            if notice.kind == "classStart" and notice.scheduled > now + timedelta(
                                days=1
                            ):
                                continue
                            key = (
                                recipient,
                                f"{group}/{notice.source}/{notice.scheduled.isoformat()}",
                            )
                            value = (notice.expires, notice.text)
                            if published.get(key) == value:
                                continue
                            await events.publish(
                                recipient,
                                key[1],
                                notice.kind,
                                notice.text,
                                notice.expires,
                                scheduled=notice.scheduled,
                                group=group,
                                source=notice.source,
                                version=int(clock().timestamp() * 1_000_000),
                            )
                            published[key] = value
                except PortalError as error:
                    logger.warning("Schedule notification source returned %d", error.status)
        except PortalError as error:
            logger.warning("Schedule notification recipients unavailable (%d)", error.status)
        await asyncio.sleep(POLL_SECONDS)
