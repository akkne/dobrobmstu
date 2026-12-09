import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from uuid import uuid4

import asyncpg
import pytest

from schedule_bot.users import Users


@asynccontextmanager
async def database(path: Path) -> AsyncIterator[Users]:
    dsn = os.getenv("TELEGRAM_TEST_DATABASE_URL")
    if not dsn:
        pytest.skip("Set TELEGRAM_TEST_DATABASE_URL to run PostgreSQL integration tests")
    schema = "telegram_test_" + uuid4().hex
    async with asyncpg.create_pool(dsn) as admin:
        await admin.execute(f"CREATE SCHEMA {schema}")
        try:
            async with asyncpg.create_pool(dsn, server_settings={"search_path": schema}) as pool:
                users = Users(pool)
                await users.initialize(path)
                yield users
        finally:
            await admin.execute(f"DROP SCHEMA {schema} CASCADE")


class Producer:
    def __init__(self) -> None:
        self.records: list[tuple[str, bytes, bytes]] = []

    async def send_and_wait(self, topic: str, *, key: bytes, value: bytes) -> None:
        self.records.append((topic, key, value))
