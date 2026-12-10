import asyncio
import logging
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Literal
from uuid import UUID

from aiokafka import AIOKafkaConsumer, TopicPartition
from pydantic import AwareDatetime, BaseModel, Field, ValidationError

from .events import Events
from .messages import MOSCOW, local
from .portal import GroupId, Portal, PortalError

logger = logging.getLogger(__name__)
CHANGE_SOURCE = "scheduling:change:"


class Placement(BaseModel):
    groupIds: list[GroupId]
    startsAt: AwareDatetime
    previousStartsAt: AwareDatetime | None = None


class LessonChange(BaseModel):
    eventId: UUID
    type: Literal["LessonRescheduled", "LessonCancelled"]
    schemaVersion: Literal[1]
    source: Literal["scheduling"]
    entityType: Literal["lesson"]
    entityId: GroupId
    entityVersion: int = Field(gt=0, lt=2**63)
    data: Placement


async def relay_change(change: LessonChange, portal: Portal, events: Events, now: datetime) -> None:
    start = change.data.startsAt
    if not now - timedelta(minutes=1) < start <= now + timedelta(days=7):
        return
    expires = start + timedelta(minutes=1)
    groups = set(change.data.groupIds)
    source = f"{CHANGE_SOURCE}{change.entityId}:{change.entityVersion}"
    stamp = start.astimezone(MOSCOW).strftime("%d.%m %H:%M")
    async for recipient in portal.recipients():
        try:
            identity = await portal.resolve(recipient)
            if identity is None or groups.isdisjoint(await portal.groups(identity)):
                continue
            if not await portal.can_read_change(identity, change.entityId, change.entityVersion):
                continue
        except PortalError as error:
            if error.status in {401, 403, 404}:
                continue
            raise
        if change.type == "LessonCancelled":
            title = local(identity.language, "Занятие отменено", "Class cancelled")
        else:
            title = local(
                identity.language,
                "Изменилось время или аудитория занятия",
                "Class time or room changed",
            )
        text = f"{title} · {stamp} MSK"
        old = change.data.previousStartsAt
        if old is not None and old != start:
            previous = old.astimezone(MOSCOW).strftime("%d.%m %H:%M")
            text = f"{title} · {previous} → {stamp} MSK"
        await events.publish(
            recipient,
            f"scheduling/events/{change.eventId}",
            "scheduleChange",
            text,
            expires,
            scheduled=start,
            source=source,
        )


async def consume_changes(
    bootstrap: str, portal: Portal, events: Events, clock: Callable[[], datetime]
) -> None:
    async with AIOKafkaConsumer(
        "scheduling.events.v1",
        bootstrap_servers=bootstrap,
        group_id="telegram-scheduling-changes-v1",
        enable_auto_commit=False,
        auto_offset_reset="earliest",
        max_poll_interval_ms=900_000,
    ) as consumer:
        async for record in consumer:
            offset = {TopicPartition(record.topic, record.partition): record.offset + 1}
            try:
                change = LessonChange.model_validate_json(record.value)
            except (ValidationError, TypeError):
                await consumer.commit(offset)
                continue
            while True:
                try:
                    await relay_change(change, portal, events, clock())
                    break
                except PortalError as error:
                    logger.warning("Schedule change authorization deferred (%d)", error.status)
                    await asyncio.sleep(5)
            await consumer.commit(offset)
