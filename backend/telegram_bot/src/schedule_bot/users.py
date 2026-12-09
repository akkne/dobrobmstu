"""Telegram owns user identities, subscriptions and the ephemeral link challenge."""

from __future__ import annotations

import hashlib
import re
import secrets
from datetime import datetime
from pathlib import Path
from typing import cast
from uuid import UUID, uuid4

import aiosqlite
import asyncpg

from .preferences import Language, Preferences

SCHEMA = """
CREATE TABLE IF NOT EXISTS bot_users (
    chat_id bigint PRIMARY KEY,
    local_id uuid NOT NULL UNIQUE,
    portal_id uuid UNIQUE,
    group_name text,
    first_minutes integer NOT NULL DEFAULT 60,
    next_minutes integer NOT NULL DEFAULT 10,
    language text NOT NULL DEFAULT 'ru',
    grade_key text UNIQUE
);
CREATE TABLE IF NOT EXISTS link_challenges (
    portal_id uuid PRIMARY KEY,
    digest text NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL
);
"""


class Users:
    def __init__(self, pool: asyncpg.Pool) -> None:
        self.pool = pool

    async def initialize(self, legacy: Path) -> None:
        await self.pool.execute(SCHEMA)
        if not legacy.is_file():
            return
        async with aiosqlite.connect(legacy.resolve().as_uri() + "?mode=ro", uri=True) as db:
            async with db.execute("SELECT name FROM sqlite_master WHERE type='table'") as cursor:
                tables = {r[0] async for r in cursor}
            if "preferences" not in tables:
                return
            keys: dict[int, str] = {}
            if "grades_links" in tables:
                async with db.execute("SELECT chat_id, link_hash FROM grades_links") as cursor:
                    keys = {r[0]: r[1] async for r in cursor}
            async with db.execute("SELECT * FROM preferences") as cursor:
                rows = {r[0]: tuple(r) for r in await cursor.fetchall()}
            for chat in keys:
                rows.setdefault(chat, (chat, None, 60, 10, "ru"))
            async with self.pool.acquire() as conn, conn.transaction():
                await conn.executemany(
                    "INSERT INTO bot_users(chat_id,group_name,first_minutes,next_minutes,language,"
                    "grade_key,local_id) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING",
                    [(*row, keys.get(chat), uuid4()) for chat, row in rows.items()],
                )

    @staticmethod
    def _prefs(row: asyncpg.Record) -> Preferences:
        return Preferences(
            row["chat_id"],
            row["group_name"],
            row["first_minutes"],
            row["next_minutes"],
            cast("Language", row["language"]),
        )

    async def get(self, chat_id: int) -> Preferences:
        row = await self.pool.fetchrow("SELECT * FROM bot_users WHERE chat_id=$1", chat_id)
        return self._prefs(row) if row else Preferences(chat_id)

    async def save(self, preferences: Preferences) -> None:
        p = preferences
        await self.pool.execute(
            "INSERT INTO bot_users(chat_id,local_id,group_name,first_minutes,next_minutes,language)"
            " VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(chat_id) DO UPDATE SET "
            "group_name=excluded.group_name, first_minutes=excluded.first_minutes, "
            "next_minutes=excluded.next_minutes, language=excluded.language",
            p.chat_id,
            uuid4(),
            p.group,
            p.first_minutes,
            p.next_minutes,
            p.language,
        )

    async def subscribers(self) -> list[Preferences]:
        rows = await self.pool.fetch("SELECT * FROM bot_users WHERE group_name IS NOT NULL")
        return [self._prefs(row) for row in rows]

    async def identity(self, chat_id: int) -> tuple[UUID, bool]:
        row = await self.pool.fetchrow(
            "SELECT coalesce(portal_id,local_id) id, portal_id IS NOT NULL linked "
            "FROM bot_users WHERE chat_id=$1",
            chat_id,
        )
        return row["id"], row["linked"]

    async def recipient(self, identity: UUID) -> Preferences | None:
        row = await self.pool.fetchrow(
            "SELECT * FROM bot_users WHERE portal_id=$1 OR (portal_id IS NULL AND local_id=$1)",
            identity,
        )
        return self._prefs(row) if row else None

    async def set_grades_link(self, chat_id: int, link_hash: str | None) -> None:
        await self.pool.execute(
            "INSERT INTO bot_users(chat_id,local_id,grade_key) VALUES($1,$2,$3) "
            "ON CONFLICT(chat_id) DO UPDATE SET grade_key=excluded.grade_key",
            chat_id,
            uuid4(),
            link_hash,
        )

    async def grades_recipient(self, link_hash: str) -> int | None:
        value = await self.pool.fetchval(
            "SELECT chat_id FROM bot_users WHERE grade_key=$1", link_hash
        )
        return int(value) if value is not None else None

    async def grades_identity(self, link_hash: str) -> UUID | None:
        return cast(
            UUID | None,
            await self.pool.fetchval(
                "SELECT coalesce(portal_id,local_id) FROM bot_users WHERE grade_key=$1", link_hash
            ),
        )

    async def has_portal(self, chat_id: int) -> bool:
        return bool(
            await self.pool.fetchval(
                "SELECT portal_id IS NOT NULL FROM bot_users WHERE chat_id=$1", chat_id
            )
        )

    async def linked(self, portal_id: UUID) -> bool:
        return bool(
            await self.pool.fetchval(
                "SELECT EXISTS(SELECT 1 FROM bot_users WHERE portal_id=$1)", portal_id
            )
        )

    async def issue(self, portal_id: UUID) -> tuple[str, datetime]:
        token = secrets.token_urlsafe(32)
        expires = await self.pool.fetchval(
            "INSERT INTO link_challenges VALUES ($1,$2,now()+interval '10 minutes') "
            "ON CONFLICT(portal_id) DO UPDATE SET digest=excluded.digest,expires_at=excluded.expires_at "
            "RETURNING expires_at",
            portal_id,
            hashlib.sha256(token.encode()).hexdigest(),
        )
        return token, expires

    async def redeem(self, token: str, chat_id: int) -> bool:
        if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
            return False
        digest = hashlib.sha256(token.encode()).hexdigest()
        try:
            async with self.pool.acquire() as conn, conn.transaction():
                portal_id = await conn.fetchval(
                    "DELETE FROM link_challenges WHERE digest=$1 AND expires_at>now() RETURNING portal_id",
                    digest,
                )
                if portal_id is None:
                    return False
                result = await conn.fetchval(
                    "INSERT INTO bot_users(chat_id,local_id,portal_id) VALUES ($1,$2,$3) "
                    "ON CONFLICT(chat_id) DO UPDATE SET portal_id=excluded.portal_id "
                    "WHERE bot_users.portal_id IS NULL OR bot_users.portal_id=excluded.portal_id "
                    "RETURNING true",
                    chat_id,
                    uuid4(),
                    portal_id,
                )
                return bool(result)
        except asyncpg.UniqueViolationError:
            return False

    async def unlink(self, portal_id: UUID) -> None:
        async with self.pool.acquire() as conn, conn.transaction():
            await conn.execute("DELETE FROM link_challenges WHERE portal_id=$1", portal_id)
            await conn.execute(
                "UPDATE bot_users SET portal_id=NULL, grade_key=NULL,local_id=$2 WHERE portal_id=$1",
                portal_id,
                uuid4(),
            )
