from dataclasses import dataclass
from datetime import datetime

import aiosqlite

SCHEMA = """
CREATE TABLE IF NOT EXISTS change_snapshots (
    source_key TEXT PRIMARY KEY,
    snapshot TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS change_outbox (
    id INTEGER PRIMARY KEY,
    chat_id INTEGER NOT NULL,
    group_name TEXT,
    message TEXT NOT NULL,
    expires_at INTEGER NOT NULL
);
"""


@dataclass(frozen=True)
class ChangeMessage:
    chat_id: int
    message: str
    group: str | None = None


@dataclass(frozen=True)
class PendingChange:
    id: int
    chat_id: int
    message: str
    group: str | None
    expires_at: int


class ChangeStore:
    """Owns its connection so snapshot and outbox writes share a transaction."""

    def __init__(self, connection: aiosqlite.Connection) -> None:
        self.connection = connection

    async def initialize(self) -> None:
        async with self.connection.executescript(SCHEMA):
            pass

    async def load(self, source_key: str) -> str | None:
        async with self.connection.execute(
            "SELECT snapshot FROM change_snapshots WHERE source_key = ?", (source_key,)
        ) as cursor:
            row = await cursor.fetchone()
        return str(row[0]) if row else None

    async def record(
        self, source_key: str, snapshot: str, messages: list[ChangeMessage], expires_at: datetime
    ) -> None:
        async with self.connection.execute("BEGIN IMMEDIATE"):
            pass
        try:
            async with self.connection.execute(
                "INSERT INTO change_snapshots VALUES (?, ?) "
                "ON CONFLICT(source_key) DO UPDATE SET snapshot = excluded.snapshot",
                (source_key, snapshot),
            ):
                pass
            if messages:
                async with self.connection.executemany(
                    "INSERT INTO change_outbox (chat_id, group_name, message, expires_at) "
                    "VALUES (?, ?, ?, ?)",
                    [
                        (m.chat_id, m.group, m.message, int(expires_at.timestamp()))
                        for m in messages
                    ],
                ):
                    pass
            await self.connection.commit()
        except BaseException:
            await self.connection.rollback()
            raise

    async def discard_expired(self, now: datetime) -> None:
        async with self.connection.execute(
            "DELETE FROM change_outbox WHERE expires_at <= ?", (int(now.timestamp()),)
        ):
            pass

    async def pending(self) -> list[PendingChange]:
        async with self.connection.execute(
            "SELECT id, chat_id, message, group_name, expires_at "
            "FROM change_outbox ORDER BY id LIMIT 30"
        ) as cursor:
            return [PendingChange(row[0], row[1], row[2], row[3], row[4]) async for row in cursor]

    async def finish(self, change_id: int) -> None:
        async with self.connection.execute("DELETE FROM change_outbox WHERE id = ?", (change_id,)):
            pass
