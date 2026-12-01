from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.models import Setting


async def now(session: AsyncSession) -> datetime:
    value = await session.get(Setting, "clock")

    if value and value.value.get("fixed"):
        return datetime.fromisoformat(value.value["fixed"])

    return datetime.now(UTC)
