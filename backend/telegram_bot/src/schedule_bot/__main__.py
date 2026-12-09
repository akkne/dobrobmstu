from __future__ import annotations

import asyncio
import logging
import os
import re
import signal
from dataclasses import dataclass
from datetime import datetime, time
from pathlib import Path
from urllib.parse import urlsplit

import aiohttp
import asyncpg
from aiokafka import AIOKafkaConsumer, AIOKafkaProducer

from .calendar_monitor import CalendarMonitor
from .calendar_source import BmstuCalendar
from .commands import Commands
from .delivery import consume
from .events import Events
from .grades_api import closeable_server, create_app
from .linking import add_link_routes
from .schedule import MOSCOW, ScheduleFile
from .schedule_events import publish_schedule
from .snapshots import Snapshots
from .telegram import Telegram, TelegramError, retry_delay
from .users import Users

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Settings:
    token: str
    api_base: str
    schedule_path: Path
    db_path: Path
    digest_time: time
    bootstrap_servers: str
    calendar_minutes: int
    grade_host: str
    grade_port: int

    @classmethod
    def from_env(cls) -> Settings:
        token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
        if re.fullmatch(r"[0-9]+:[A-Za-z0-9_-]+", token) is None:
            raise ValueError("Set TELEGRAM_BOT_TOKEN to the token from BotFather")
        raw_time = os.environ.get("TELEGRAM_DIGEST_TIME", "20:00")
        if re.fullmatch(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]", raw_time) is None:
            raise ValueError("Set TELEGRAM_DIGEST_TIME to HH:MM (MSK)")
        api_base = os.environ.get("TELEGRAM_API_BASE", "https://api.telegram.org")
        parsed = urlsplit(api_base)
        if parsed.scheme not in {"https", "http"} or not parsed.hostname:
            raise ValueError("Set TELEGRAM_API_BASE to a Telegram Bot API URL")
        bootstrap = os.environ.get("TELEGRAM_KAFKA_BOOTSTRAP_SERVERS", "kafka:9092").strip()
        if not bootstrap:
            raise ValueError("Set TELEGRAM_KAFKA_BOOTSTRAP_SERVERS")
        raw_calendar = os.environ.get("TELEGRAM_CALENDAR_INTERVAL_MINUTES", "15")
        if not re.fullmatch(r"[0-9]{1,3}", raw_calendar) or not 5 <= int(raw_calendar) <= 120:
            raise ValueError("Set TELEGRAM_CALENDAR_INTERVAL_MINUTES between 5 and 120")
        raw_port = os.environ.get("TELEGRAM_GRADES_HTTP_PORT", "8092")
        if not re.fullmatch(r"[0-9]{1,5}", raw_port) or not 1 <= int(raw_port) <= 65535:
            raise ValueError("Set TELEGRAM_GRADES_HTTP_PORT to a TCP port")
        return cls(
            token,
            api_base,
            Path(os.environ.get("TELEGRAM_SCHEDULE_FILE", "schedule tables/bmstu-schedule.json")),
            Path(os.environ.get("TELEGRAM_STATE_DB", "data/state.sqlite3")),
            time.fromisoformat(raw_time),
            bootstrap,
            int(raw_calendar),
            os.environ.get("TELEGRAM_GRADES_BIND_ADDRESS", "127.0.0.1"),
            int(raw_port),
        )


def clock() -> datetime:
    return datetime.now(MOSCOW)


async def poll_commands(telegram: Telegram, commands: Commands) -> None:
    offset = 0
    seconds = 1
    configured = False
    while True:
        try:
            if not configured:
                await telegram.configure()
                configured = True
                logger.info("Telegram commands registered")
            for update_id, incoming in await telegram.poll(offset):
                if incoming is not None:
                    try:
                        await commands.handle(incoming)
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


async def run(settings: Settings) -> None:
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for signum in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(signum, stop.set)
    schedule = ScheduleFile(settings.schedule_path)
    await asyncio.to_thread(schedule.refresh)
    async with (
        asyncpg.create_pool(
            host=os.getenv("TELEGRAM_DB_HOST", "telegram-db"),
            port=int(os.getenv("TELEGRAM_DB_PORT", "5432")),
            database="telegram",
            user="telegram",
            password=os.environ["TELEGRAM_DB_PASSWORD"],
        ) as pool,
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
    ):
        users = Users(pool)
        await users.initialize(settings.db_path)
        telegram = Telegram(session, settings.token, settings.api_base)
        events = Events(producer)
        snapshots = Snapshots(producer)
        await snapshots.restore(settings.bootstrap_servers)
        calendar = CalendarMonitor(
            BmstuCalendar(session), schedule, snapshots, users, events, clock
        )
        commands = Commands(users, schedule, telegram, clock, settings.digest_time)
        app = create_app(users, clock, events)
        me = await telegram.call("getMe", {})
        add_link_routes(
            app, users, session, os.getenv("SSO_ORIGIN", "http://sso:8080"), me["username"]
        )
        async with (
            closeable_server(app, settings.grade_host, settings.grade_port),
            asyncio.TaskGroup() as tasks,
        ):
            workers = (
                tasks.create_task(poll_commands(telegram, commands)),
                tasks.create_task(
                    publish_schedule(schedule, users, events, clock, settings.digest_time)
                ),
                tasks.create_task(
                    consume(
                        consumer,
                        producer,
                        users,
                        telegram,
                        session,
                        os.getenv("NOTIFICATIONS_ORIGIN", "http://notifications:8080"),
                        schedule,
                        clock,
                    )
                ),
                tasks.create_task(calendar.run(settings.calendar_minutes)),
            )
            await stop.wait()
            for worker in workers:
                worker.cancel()


def main() -> None:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    try:
        settings = Settings.from_env()
    except ValueError as error:
        raise SystemExit(str(error)) from None
    asyncio.run(run(settings))


if __name__ == "__main__":
    main()
