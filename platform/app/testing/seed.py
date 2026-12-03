import asyncio
from datetime import date, datetime

from sqlalchemy import Date, DateTime, insert, text
from sqlalchemy.ext.asyncio import AsyncSession

from app import models  # noqa: F401
from app.config import settings
from app.infrastructure.database import Base, Session, engine, lock
from app.infrastructure.models import Setting
from app.modules.auth.service import password_hash
from app.testing.generator import generate, maps


async def load(session: AsyncSession, data: dict, metadata: dict) -> None:
    for table in Base.metadata.sorted_tables:
        records = data.get(table.name, [])

        if not records:
            continue

        for record in records:
            for col in table.columns:
                value = record.get(col.name)

                if value is not None and isinstance(value, str):
                    if isinstance(col.type, DateTime):
                        record[col.name] = datetime.fromisoformat(value)
                    elif isinstance(col.type, Date):
                        record[col.name] = date.fromisoformat(value)

        for start in range(0, len(records), 500):
            await session.execute(insert(table), records[start : start + 500])

    session.add(Setting(key="campus", value=maps(data)))
    session.add(Setting(key="initialized", value=metadata))


async def seed(
    session: AsyncSession,
    size: str = "small",
    seed_value: int = 42,
) -> None:
    await lock(session, "seed")

    if await session.get(Setting, "initialized"):
        return

    data = generate(seed_value, size)
    hashed = password_hash("volga-demo")

    for user in data["users"]:
        user["password_hash"] = hashed

    await load(session, data, data["metadata"])
    await session.flush()


async def main() -> None:
    async with Session.begin() as session:
        await session.execute(text("SELECT pg_advisory_xact_lock_shared(192001)"))

        await seed(session, settings.dataset, settings.seed)

    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
