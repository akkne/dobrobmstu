import json
from collections.abc import Callable
from datetime import datetime, timedelta
from uuid import UUID

import aiohttp
from aiokafka import AIOKafkaConsumer, AIOKafkaProducer

from .messages import render, unsubscribe_keyboard
from .notifications import Notice, digest
from .schedule import ScheduleFile
from .telegram import Telegram, TelegramError
from .users import Users


async def consume(
    consumer: AIOKafkaConsumer,
    producer: AIOKafkaProducer,
    users: Users,
    telegram: Telegram,
    session: aiohttp.ClientSession,
    origin: str,
    schedule: ScheduleFile,
    clock: Callable[[], datetime],
) -> None:
    async for record in consumer:
        try:
            body = json.loads(record.value)
            path = f"{origin}/internal/telegram/{UUID(body['id'])}/{UUID(body['attempt'])}"
        except (ValueError, KeyError, TypeError, AttributeError):
            await consumer.commit()
            continue
        async with session.post(path + "/claim", allow_redirects=False) as response:
            if response.status == 204:
                await consumer.commit()
                continue
            response.raise_for_status()

        user = await users.recipient(UUID(body["recipientId"]))
        outcome, delay = "unlinked", 0
        if user is not None:
            current = not body["group"] or user.group == body["group"]
            source = body["sourceRef"]
            if current and body["type"] == "grades" and source:
                current = await users.grades_recipient(source) == user.chat_id
            text, keyboard, mode = body["text"], None, None
            if current and body["type"] in {"classStart", "digest"} and body["group"] and source:
                group = schedule.find(body["group"])
                try:
                    kind, timestamp, page = source.split("/")
                    when, part = datetime.fromisoformat(timestamp), int(page)
                    if group is None or part < 0:
                        raise ValueError("unavailable group or page")
                    if kind == "digest":
                        notice = digest(group, when.date() + timedelta(days=1), when.time())
                    elif kind in {"first", "next"}:
                        lessons = tuple(
                            x for x in group.lessons_on(when.date()) or () if x.starts_at == when
                        )
                        if not lessons:
                            raise ValueError("slot removed")
                        notice = Notice(
                            "first" if kind == "first" else "next",
                            when.date(),
                            when,
                            when + timedelta(minutes=1),
                            lessons,
                            when.time(),
                        )
                    else:
                        raise ValueError("unknown source")
                    pages = render(notice, group.name, user.language)
                    text = pages[part]
                    if kind == "digest":
                        mode = "HTML"
                        if part == len(pages) - 1:
                            keyboard = unsubscribe_keyboard(group.name, user.language)
                except (ValueError, IndexError):
                    current = False
            outcome = "obsolete"
            if current and clock() < datetime.fromisoformat(body["expiresAt"]):
                try:
                    await telegram.send(user.chat_id, text, keyboard=keyboard, parse_mode=mode)
                    outcome = "sent"
                except TelegramError as error:
                    outcome = "retry" if error.retryable else "rejected"
                    delay = max(10, error.delay)
        await producer.send_and_wait(
            "notifications.telegram-results.v1",
            key=record.key,
            value=json.dumps(
                {
                    "id": body["id"],
                    "attempt": body["attempt"],
                    "status": outcome,
                    "retryAfter": delay,
                }
            ).encode(),
        )
        await consumer.commit()
