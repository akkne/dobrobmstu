from datetime import datetime
from typing import cast

import aiosqlite

from .preferences import Language, Preferences

SCHEMA = """
CREATE TABLE IF NOT EXISTS preferences (
    chat_id INTEGER PRIMARY KEY,
    group_name TEXT,
    first_minutes INTEGER NOT NULL CHECK (first_minutes BETWEEN 0 AND 180),
    next_minutes INTEGER NOT NULL CHECK (next_minutes BETWEEN 0 AND 180),
    language TEXT NOT NULL CHECK (language IN ('ru', 'en'))
);
CREATE TABLE IF NOT EXISTS delivered_parts (
    delivery_key TEXT NOT NULL,
    part INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    PRIMARY KEY (delivery_key, part)
);
"""


class SqliteStore:
    def __init__(self, connection: aiosqlite.Connection) -> None:
        self.connection = connection

    async def initialize(self) -> None:
        async with self.connection.executescript(SCHEMA):
            pass

    @staticmethod
    def _preferences(row: aiosqlite.Row) -> Preferences:
        return Preferences(row[0], row[1], row[2], row[3], cast("Language", row[4]))

    async def get(self, chat_id: int) -> Preferences:
        async with self.connection.execute(
            "SELECT chat_id, group_name, first_minutes, next_minutes, language "
            "FROM preferences WHERE chat_id = ?",
            (chat_id,),
        ) as cursor:
            row = await cursor.fetchone()
        return self._preferences(row) if row else Preferences(chat_id)

    async def subscribers(self) -> list[Preferences]:
        async with self.connection.execute(
            "SELECT chat_id, group_name, first_minutes, next_minutes, language "
            "FROM preferences WHERE group_name IS NOT NULL"
        ) as cursor:
            return [self._preferences(row) async for row in cursor]

    async def save(self, preferences: Preferences) -> None:
        async with self.connection.execute(
            """
            INSERT INTO preferences VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(chat_id) DO UPDATE SET group_name = excluded.group_name,
                first_minutes = excluded.first_minutes, next_minutes = excluded.next_minutes,
                language = excluded.language
            """,
            (
                preferences.chat_id,
                preferences.group,
                preferences.first_minutes,
                preferences.next_minutes,
                preferences.language,
            ),
        ):
            pass

    async def finished(self, key: str, part: int) -> bool:
        async with self.connection.execute(
            "SELECT 1 FROM delivered_parts WHERE delivery_key = ? AND part = ?", (key, part)
        ) as cursor:
            return await cursor.fetchone() is not None

    async def mark_finished(self, key: str, part: int, expires_at: datetime) -> None:
        async with self.connection.execute(
            "INSERT OR IGNORE INTO delivered_parts VALUES (?, ?, ?)",
            (key, part, int(expires_at.timestamp())),
        ):
            pass

    async def prune(self, now: datetime) -> None:
        async with self.connection.execute(
            "DELETE FROM delivered_parts WHERE expires_at <= ?", (int(now.timestamp()),)
        ):
            pass
