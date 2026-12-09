import json
from collections.abc import Callable
from datetime import datetime
from uuid import UUID

import aiohttp
from aiokafka import AIOKafkaConsumer

from .schedule import ScheduleFile
from .telegram import Telegram, TelegramError
from .users import Users


async def consume(
    consumer: AIOKafkaConsumer,
    users: Users,
    telegram: Telegram,
    session: aiohttp.ClientSession,
    origin: str,
    schedule: ScheduleFile,
    clock: Callable[[], datetime],
) -> None:
    async for record in consumer:
        try:
            job = json.loads(record.value)
            path = f"{origin}/internal/telegram/{UUID(job['id'])}/{UUID(job['attempt'])}"
        except (ValueError, KeyError, TypeError, AttributeError):
            await consumer.commit()
            continue
        async with session.post(path + "/claim", allow_redirects=False) as response:
            if response.status == 204:
                await consumer.commit()
                continue
            response.raise_for_status()
            body = await response.json()
        user = await users.recipient(UUID(body["recipientId"]))
        outcome, delay = "unlinked", 0
        if user is not None:
            current = not body["group"] or user.group == body["group"]
            source = body["sourceRef"]
            if current and body["type"] == "grades" and source:
                current = await users.grades_recipient(source) == user.chat_id
            if current and body["type"] == "classStart" and body["group"] and source:
                group = schedule.find(body["group"])
                start = datetime.fromisoformat(source)
                current = bool(
                    group
                    and any(x.starts_at == start for x in group.lessons_on(start.date()) or ())
                )
            outcome = "obsolete"
            if current and clock() < datetime.fromisoformat(body["expiresAt"]):
                try:
                    await telegram.send(user.chat_id, body["text"])
                    outcome = "sent"
                except TelegramError as error:
                    outcome = "retry" if error.retryable else "rejected"
                    delay = max(10, error.delay)
        async with session.post(
            path + "/result", json={"status": outcome, "retryAfter": delay}, allow_redirects=False
        ) as response:
            response.raise_for_status()
        await consumer.commit()
