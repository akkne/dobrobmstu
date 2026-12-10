import asyncio
import json
import logging
import re
from collections.abc import Callable
from datetime import date, datetime, timedelta
from uuid import UUID

import aiohttp
from aiokafka import AIOKafkaConsumer, AIOKafkaProducer, TopicPartition
from pydantic import AwareDatetime, BaseModel, Field, ValidationError

from .lesson_changes import CHANGE_SOURCE
from .messages import MOSCOW, day_start, lesson_line, local, split_text, timetable
from .portal import Identity, Portal, PortalError
from .schedule_events import SOURCE_PREFIX
from .telegram import Telegram, TelegramError

logger = logging.getLogger(__name__)


class Job(BaseModel):
    id: UUID
    attempt: UUID
    recipientId: UUID
    text: str = Field(min_length=1, max_length=4096)
    type: str
    group: str | None = Field(default=None, max_length=256)
    sourceRef: str | None = None
    scheduledAt: AwareDatetime | None = None
    expiresAt: AwareDatetime


async def delivery_text(job: Job, portal: Portal, user: Identity) -> str | None:
    source = job.sourceRef or ""
    if job.type == "grades" and re.fullmatch(r"[a-f0-9]{64}", source):
        # Links used by the retired personal grade monitor are revoked at cutover.
        return None
    if job.type == "grades" and source == "directory:grade":
        return local(
            user.language,
            job.text,
            "A grade changed. Open the portal for details.",
        )
    if job.type == "scheduleChange" and source.startswith(CHANGE_SOURCE):
        try:
            lesson_id, version = source.removeprefix(CHANGE_SOURCE).split(":")
            rev = int(version)
            if not 0 < rev < 2**63:
                return None
        except ValueError:
            return None
        return job.text if await portal.can_read_change(user, lesson_id, rev) else None
    if not job.group:
        return job.text
    if not source.startswith(SOURCE_PREFIX):
        return job.text if job.group in await portal.groups(user) else None

    if job.type == "classStart" and job.scheduledAt is not None:
        day = job.scheduledAt.astimezone(MOSCOW).date()
        lessons = await portal.lessons(
            user, job.group, day_start(day), day_start(day + timedelta(days=1))
        )
        lesson_id = source.removeprefix(f"{SOURCE_PREFIX}lesson:")
        for lesson in lessons:
            if lesson.id == lesson_id and lesson.startsAt == job.scheduledAt:
                return f"🔔 {lesson_line(lesson, user.language)}"
        return None
    if job.type == "digest":
        try:
            day_value, page_value = source.removeprefix(f"{SOURCE_PREFIX}digest:").split(":")
            day, page = date.fromisoformat(day_value), int(page_value)
            if page < 0:
                return None
        except ValueError:
            return None
        lessons = await portal.lessons(
            user, job.group, day_start(day), day_start(day + timedelta(days=1))
        )
        pages = list(split_text(timetable(day, lessons, user.language)))
        return pages[page] if page < len(pages) else None
    return None


async def deliver(
    job: Job, portal: Portal, telegram: Telegram, clock: Callable[[], datetime]
) -> tuple[str, int]:
    try:
        user = await portal.resolve(job.recipientId)
        if user is None:
            return "unlinked", 0
        if clock() >= job.expiresAt:
            return "obsolete", 0
        text = await delivery_text(job, portal, user)
        if text is None or clock() >= job.expiresAt:
            return "obsolete", 0
        for part in split_text(text):
            await telegram.send(user.chatId, part)
    except PortalError as error:
        if error.status in {403, 404}:
            return "obsolete", 0
        return "retry", 10
    except TelegramError as error:
        return ("retry" if error.retryable else "rejected"), max(10, error.delay)
    return "sent", 0


async def claim(session: aiohttp.ClientSession, origin: str, job: Job) -> bool:
    url = f"{origin}/internal/telegram/{job.id}/{job.attempt}/claim"
    while True:
        try:
            async with session.post(
                url, timeout=aiohttp.ClientTimeout(total=5), allow_redirects=False
            ) as response:
                if response.status in {200, 204}:
                    return response.status == 200
                logger.warning("Notification claim returned %d", response.status)
        except (aiohttp.ClientError, TimeoutError):
            logger.warning("Notification claim unavailable")
        await asyncio.sleep(2)


async def consume(
    consumer: AIOKafkaConsumer,
    producer: AIOKafkaProducer,
    portal: Portal,
    telegram: Telegram,
    session: aiohttp.ClientSession,
    origin: str,
    clock: Callable[[], datetime],
) -> None:
    async for record in consumer:
        offset = {TopicPartition(record.topic, record.partition): record.offset + 1}
        try:
            job = Job.model_validate_json(record.value)
        except (ValidationError, TypeError):
            logger.warning("Invalid notification job at offset %d", record.offset)
            await consumer.commit(offset)
            continue
        if await claim(session, origin, job):
            outcome, delay = await deliver(job, portal, telegram, clock)
            await producer.send_and_wait(
                "notifications.telegram-results.v1",
                key=record.key,
                value=json.dumps(
                    {
                        "id": str(job.id),
                        "attempt": str(job.attempt),
                        "status": outcome,
                        "retryAfter": delay,
                    }
                ).encode(),
            )
        await consumer.commit(offset)
