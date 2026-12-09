from dataclasses import dataclass
from datetime import datetime
from typing import cast

import aiosqlite

from .preferences import Language, Preferences

SCHEMA = """
CREATE TABLE IF NOT EXISTS preferences (
    chat_id INTEGER PRIMARY KEY,
    group_name TEXT,
    first_minutes INTEGER NOT NULL CHECK (first_minutes BETWEEN -1 AND 180),
    next_minutes INTEGER NOT NULL CHECK (next_minutes BETWEEN -1 AND 180),
    language TEXT NOT NULL CHECK (language IN ('ru', 'en'))
);
CREATE TABLE IF NOT EXISTS delivered_parts (
    delivery_key TEXT NOT NULL,
    part INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    PRIMARY KEY (delivery_key, part)
);
CREATE TABLE IF NOT EXISTS grades_links (
    chat_id INTEGER PRIMARY KEY,
    link_hash TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS grade_alerts (
    event_id TEXT PRIMARY KEY,
    link_hash TEXT NOT NULL,
    chat_id INTEGER NOT NULL,
    message TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    sent INTEGER NOT NULL DEFAULT 0
);
"""


@dataclass(frozen=True)
class GradeAlert:
    event_id: str
    link_hash: str
    chat_id: int
    message: str


class SqliteStore:
    def __init__(self, connection: aiosqlite.Connection) -> None:
        self.connection = connection

    async def initialize(self) -> None:
        async with self.connection.executescript(SCHEMA):
            pass
        async with self.connection.execute(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'preferences'"
        ) as cursor:
            row = await cursor.fetchone()
        if row and "BETWEEN 0 AND 180" in row[0].upper():
            async with self.connection.executescript(
                """
                BEGIN IMMEDIATE;
                ALTER TABLE preferences RENAME TO preferences_legacy;
                CREATE TABLE preferences (
                    chat_id INTEGER PRIMARY KEY,
                    group_name TEXT,
                    first_minutes INTEGER NOT NULL CHECK (first_minutes BETWEEN -1 AND 180),
                    next_minutes INTEGER NOT NULL CHECK (next_minutes BETWEEN -1 AND 180),
                    language TEXT NOT NULL CHECK (language IN ('ru', 'en'))
                );
                INSERT INTO preferences (chat_id, group_name, first_minutes, next_minutes, language)
                SELECT chat_id, group_name,
                    CASE WHEN first_minutes = 0 THEN -1 ELSE first_minutes END,
                    CASE WHEN next_minutes = 0 THEN -1 ELSE next_minutes END,
                    language
                FROM preferences_legacy;
                DROP TABLE preferences_legacy;
                COMMIT;
                """
            ):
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

    async def set_grades_link(self, chat_id: int, link_hash: str | None) -> None:
        if link_hash is None:
            async with self.connection.execute(
                "DELETE FROM grades_links WHERE chat_id = ?", (chat_id,)
            ):
                return
        async with self.connection.execute(
            "INSERT INTO grades_links VALUES (?, ?) "
            "ON CONFLICT(chat_id) DO UPDATE SET link_hash = excluded.link_hash",
            (chat_id, link_hash),
        ):
            pass

    async def grades_recipient(self, link_hash: str) -> int | None:
        async with self.connection.execute(
            "SELECT chat_id FROM grades_links WHERE link_hash = ?", (link_hash,)
        ) as cursor:
            row = await cursor.fetchone()
        return int(row[0]) if row else None

    async def enqueue_grade(self, alert: GradeAlert, expires_at: datetime) -> None:
        async with self.connection.execute(
            "INSERT OR IGNORE INTO grade_alerts (event_id, link_hash, chat_id, message, expires_at) "
            "VALUES (?, ?, ?, ?, ?)",
            (
                alert.event_id,
                alert.link_hash,
                alert.chat_id,
                alert.message,
                int(expires_at.timestamp()),
            ),
        ):
            pass

    async def pending_grades(self, now: datetime) -> list[GradeAlert]:
        async with self.connection.execute(
            "DELETE FROM grade_alerts WHERE expires_at <= ?", (int(now.timestamp()),)
        ):
            pass
        async with self.connection.execute(
            "SELECT event_id, link_hash, chat_id, message FROM grade_alerts "
            "WHERE sent = 0 ORDER BY rowid LIMIT 30"
        ) as cursor:
            return [GradeAlert(row[0], row[1], row[2], row[3]) async for row in cursor]

    async def finish_grade(self, event_id: str) -> None:
        async with self.connection.execute(
            "UPDATE grade_alerts SET sent = 1, message = '' WHERE event_id = ?", (event_id,)
        ):
            pass
