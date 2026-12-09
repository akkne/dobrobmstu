import asyncio
import json
import os
from datetime import datetime, time
from pathlib import Path

import aiohttp
import aiosqlite
from aiohttp import web
from aiokafka import AIOKafkaConsumer, AIOKafkaProducer

from schedule_bot.commands import Commands
from schedule_bot.delivery import Deliveries
from schedule_bot.kafka import TOPIC, KafkaPublisher
from schedule_bot.schedule import MOSCOW, ScheduleFile
from schedule_bot.store import SqliteStore
from schedule_bot.telegram import Telegram


def test_commands_and_delivery_through_http(schedule: ScheduleFile, tmp_path: Path) -> None:
    asyncio.run(_scenario(schedule, tmp_path))


async def _scenario(schedule: ScheduleFile, tmp_path: Path) -> None:
    responses: list[dict[str, object]] = []
    updates = [
        {"update_id": index, "message": {"chat": {"type": "private", "id": 42}, "text": text}}
        for index, text in enumerate(
            ["/group ак1-11/6", "/time 45", "/para 5", "/tomorrow", "/lang en"], start=1
        )
    ]

    async def api(request: web.Request) -> web.Response:
        method = request.match_info["method"]
        payload = await request.json()
        if method == "getUpdates":
            return web.json_response({"ok": True, "result": updates})
        if method == "sendMessage":
            responses.append(payload)
        return web.json_response({"ok": True, "result": True})

    runner = web.AppRunner(web.Application())
    runner.app.router.add_post("/bot123:synthetic/{method}", api)
    await runner.setup()
    try:
        site = web.TCPSite(runner, "127.0.0.1", 0)
        await site.start()
        address = f"http://127.0.0.1:{runner.addresses[0][1]}"
        db = tmp_path / "state.sqlite3"
        now = datetime(2026, 12, 9, 20, 1, tzinfo=MOSCOW)

        def clock() -> datetime:
            return now

        async with (
            aiohttp.ClientSession() as session,
            aiosqlite.connect(db, isolation_level=None) as conn,
        ):
            store = SqliteStore(conn)
            await store.initialize()
            telegram = Telegram(session, "123:synthetic", address)
            await telegram.configure()
            commands = Commands(store, schedule, telegram, clock, time(20))
            for _, incoming in await telegram.poll(0):
                assert incoming
                await commands.handle(incoming)
            prefs = await store.get(42)
            assert prefs.group == "АК1-11/6"
            assert (prefs.first_minutes, prefs.next_minutes, prefs.language) == (45, 5, "en")
            assert (await store.get(43)).group is None
            assert "Расписание на завтра" in str(responses[-2]["text"])

            deliveries = Deliveries(store, schedule, telegram, clock, time(20))
            key = await _publish(deliveries)
            await deliveries.deliver(key)
            assert "Tomorrow’s timetable" in str(responses[-1]["text"])
            assert responses[-1]["chat_id"] == 42
            now = datetime(2026, 12, 10, 7, 45, tzinfo=MOSCOW)
            await deliveries.deliver(await _publish(deliveries))
            assert "first class is coming up" in str(responses[-1]["text"])
            now = datetime(2026, 12, 10, 10, 10, tzinfo=MOSCOW)
            next_key = await _publish(deliveries)
            await deliveries.deliver(next_key)
            assert "A class is coming up" in str(responses[-1]["text"])

        async with (
            aiohttp.ClientSession() as session,
            aiosqlite.connect(db, isolation_level=None) as conn,
        ):
            store = SqliteStore(conn)
            telegram = Telegram(session, "123:synthetic", address)
            deliveries = Deliveries(store, schedule, telegram, clock, time(20))
            count = len(responses)
            await deliveries.deliver(next_key)
            assert len(responses) == count
            now = datetime(2026, 12, 10, 10, 15, tzinfo=MOSCOW)
            legacy_start = json.dumps([42, "АК1-11/6", "start", "2026-12-10", "10:15:00"])
            await deliveries.deliver(legacy_start.encode())
            assert len(responses) == count
            commands = Commands(store, schedule, telegram, clock, time(20))
            updates[:] = [
                {
                    "update_id": 6,
                    "message": {"chat": {"type": "private", "id": 42}, "text": "/stop"},
                }
            ]
            _, incoming = (await telegram.poll(6))[0]
            assert incoming
            await commands.handle(incoming)
            assert (await store.get(42)).group is None
            count = len(responses)
            await deliveries.deliver(next_key)
            assert len(responses) == count
    finally:
        await runner.cleanup()


async def _publish(deliveries: Deliveries) -> bytes:
    class InMemoryPublisher:
        def __init__(self) -> None:
            self.keys: list[bytes] = []

        async def publish(self, key: bytes) -> None:
            self.keys.append(key)

    bootstrap = os.getenv("TEST_KAFKA_BOOTSTRAP")
    if bootstrap:
        # Assign to the current end to isolate each assertion from earlier test records.
        from aiokafka import TopicPartition

        async with (
            AIOKafkaProducer(bootstrap_servers=bootstrap) as producer,
            AIOKafkaConsumer(bootstrap_servers=bootstrap, enable_auto_commit=False) as consumer,
        ):
            partition = TopicPartition(TOPIC, 0)
            consumer.assign([partition])
            await consumer.seek_to_end(partition)
            await deliveries.publish_due(KafkaPublisher(producer))
            record = await asyncio.wait_for(consumer.getone(), timeout=10)
            assert record.value == b"1"
            assert isinstance(json.loads(record.key), list)
            return bytes(record.key)
    publisher = InMemoryPublisher()
    await deliveries.publish_due(publisher)
    (key,) = publisher.keys
    return key
