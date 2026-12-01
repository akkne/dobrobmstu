import hashlib
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.config import settings


class Base(DeclarativeBase):
    pass


engine = create_async_engine(
    settings.database_url,
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=10,
)
Session = async_sessionmaker(engine, expire_on_commit=False)


async def lock(session: AsyncSession, resource: str) -> None:
    key = int.from_bytes(hashlib.sha256(resource.encode()).digest()[:8], signed=True)
    await session.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": key})


async def db() -> AsyncIterator[AsyncSession]:
    async with Session.begin() as session:
        await session.execute(text("SELECT pg_advisory_xact_lock_shared(192001)"))

        yield session


DB = Annotated[AsyncSession, Depends(db)]
