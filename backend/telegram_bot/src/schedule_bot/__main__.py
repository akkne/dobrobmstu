from __future__ import annotations

import asyncio
import logging
import os
import re
import signal
from dataclasses import dataclass, field
from datetime import datetime, time
from urllib.parse import urlsplit

import aiohttp
from aiokafka import AIOKafkaConsumer, AIOKafkaProducer

from .commands import Commands
from .delivery import consume
from .events import Events
from .lesson_changes import consume_changes
from .messages import MOSCOW, QUESTION_PROMPT
from .portal import Portal
from .schedule_events import publish_schedule
from .telegram import IncomingMessage, Telegram, TelegramError, retry_delay

logger = logging.getLogger(__name__)


def origin(name: str, default: str) -> str:
    value = os.getenv(name, default).rstrip("/")
    try:
        parsed = urlsplit(value)
        if (
            parsed.scheme not in {"https", "http"}
            or not parsed.hostname
            or parsed.username is not None
            or parsed.password is not None
            or parsed.path
            or parsed.query
            or parsed.fragment
            or parsed.port == 0
        ):
            raise ValueError
    except ValueError:
        raise ValueError(f"Set {name} to an HTTP origin") from None
    return value


@dataclass(frozen=True)
class Settings:
    token: str = field(repr=False)
    service_key: str = field(repr=False)
    api_base: str
    web_url: str
    sso: str
    planner: str
    directory: str
    scheduling: str
    ai: str
    notifications: str
    digest_time: time
    bootstrap_servers: str
    scheduling_events: bool

    @classmethod
    def from_env(cls) -> Settings:
        token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
        if re.fullmatch(r"[0-9]+:[A-Za-z0-9_-]+", token) is None:
            raise ValueError("Set TELEGRAM_BOT_TOKEN to the token from BotFather")
        key = os.getenv("TELEGRAM_SERVICE_KEY", "")
        if re.fullmatch(r"[A-Za-z0-9_-]{32,128}", key) is None:
            raise ValueError("Set TELEGRAM_SERVICE_KEY to the shared key configured in SSO")
        raw_time = os.getenv("TELEGRAM_DIGEST_TIME", "20:00")
        if re.fullmatch(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]", raw_time) is None:
            raise ValueError("Set TELEGRAM_DIGEST_TIME to HH:MM (MSK)")
        bootstrap = os.getenv("TELEGRAM_KAFKA_BOOTSTRAP_SERVERS", "kafka:9092").strip()
        if not bootstrap:
            raise ValueError("Set TELEGRAM_KAFKA_BOOTSTRAP_SERVERS")
        return cls(
            token,
            key,
            origin("TELEGRAM_API_BASE", "https://api.telegram.org"),
            origin("TELEGRAM_WEB_URL", "https://localhost:8443"),
            origin("SSO_ORIGIN", "http://sso:8080"),
            origin("PLANNER_ORIGIN", "http://planner:8080"),
            origin("TELEGRAM_DIRECTORY_ORIGIN", "http://academic-directory:8080"),
            origin("TELEGRAM_SCHEDULING_ORIGIN", "http://scheduling:8080"),
            origin("AI_CALL_ORIGIN", "http://ai-call-service:8080"),
            origin("NOTIFICATIONS_ORIGIN", "http://notifications:8080"),
            time.fromisoformat(raw_time),
            bootstrap,
            os.getenv("TELEGRAM_SCHEDULING_EVENTS", "false").lower() == "true",
        )


def clock() -> datetime:
    return datetime.now(MOSCOW)


async def poll_commands(telegram: Telegram, commands: Commands) -> None:
    offset = 0
    seconds = 1
    configured = False
    active: set[int] = set()

    async def question(incoming: IncomingMessage) -> None:
        try:
            await commands.handle(incoming)
        except TelegramError as error:
            logger.warning("Telegram question reply failed (%d)", error.status)
        finally:
            active.remove(incoming.chat_id)

    async with asyncio.TaskGroup() as questions:
        while True:
            try:
                if not configured:
                    await telegram.configure()
                    configured = True
                    logger.info("Telegram commands registered")
                for update_id, incoming in await telegram.poll(offset):
                    if incoming is not None:
                        try:
                            if not commands.is_question(incoming):
                                await commands.handle(incoming)
                            elif incoming.chat_id in active or len(active) >= 8:
                                await commands.unavailable(
                                    incoming.chat_id,
                                    "en" if incoming.reply_prompt == QUESTION_PROMPT[1] else "ru",
                                    busy=True,
                                )
                            else:
                                active.add(incoming.chat_id)
                                questions.create_task(question(incoming))
                        except TelegramError as error:
                            if error.status not in {400, 403}:
                                raise
                            logger.warning("Telegram command reply rejected (%d)", error.status)
                    offset = update_id + 1
                seconds = 1
            except TelegramError as error:
                if not error.retryable:
                    raise
                seconds = await retry_delay(error, seconds)


async def run(settings: Settings | None) -> None:
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for signum in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(signum, stop.set)
    if settings is None:
        logger.info("Telegram integration disabled")
        await stop.wait()
        return
    async with (
        aiohttp.ClientSession(
            timeout=aiohttp.ClientTimeout(total=35), cookie_jar=aiohttp.DummyCookieJar()
        ) as session,
        AIOKafkaProducer(
            bootstrap_servers=settings.bootstrap_servers, acks="all", enable_idempotence=True
        ) as producer,
        AIOKafkaConsumer(
            "notifications.telegram.v1",
            bootstrap_servers=settings.bootstrap_servers,
            group_id="telegram-delivery-v1",
            enable_auto_commit=False,
            auto_offset_reset="earliest",
        ) as consumer,
        asyncio.TaskGroup() as tasks,
    ):
        portal = Portal(
            session,
            settings.sso,
            settings.planner,
            settings.ai,
            settings.service_key,
            settings.directory,
            settings.scheduling,
        )
        telegram = Telegram(session, settings.token, settings.api_base)
        events = Events(producer)
        workers = [
            tasks.create_task(
                poll_commands(telegram, Commands(portal, telegram, clock, settings.web_url))
            ),
            tasks.create_task(publish_schedule(portal, events, clock, settings.digest_time)),
            tasks.create_task(
                consume(
                    consumer, producer, portal, telegram, session, settings.notifications, clock
                )
            ),
        ]
        if settings.scheduling_events:
            workers.append(
                tasks.create_task(
                    consume_changes(settings.bootstrap_servers, portal, events, clock)
                )
            )
        await stop.wait()
        for worker in workers:
            worker.cancel()


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    try:
        enabled = os.getenv("TELEGRAM_ENABLED", "true").strip().lower()
        if enabled not in {"true", "false"}:
            raise ValueError("Set TELEGRAM_ENABLED to true or false")
        settings = Settings.from_env() if enabled == "true" else None
    except ValueError as error:
        raise SystemExit(str(error)) from None
    asyncio.run(run(settings))


if __name__ == "__main__":
    main()
