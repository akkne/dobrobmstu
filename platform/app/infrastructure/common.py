from typing import Annotated, Any
from uuid import uuid4

from fastapi import HTTPException, Query
from pydantic import BaseModel, ConfigDict
from sqlalchemy import inspect
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.database import Base
from app.modules.auth.models import User

Limit = Annotated[int, Query(ge=1, le=1000)]
Offset = Annotated[int, Query(ge=0)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


def uid() -> str:
    return str(uuid4())


def row(obj: Base, exclude: tuple[str, ...] = ()) -> dict[str, Any]:
    return {
        col.key: getattr(obj, col.key)
        for col in inspect(obj).mapper.column_attrs
        if col.key not in exclude
    }


async def require[T: Base](session: AsyncSession, model: type[T], key: Any) -> T:
    obj = await session.get(model, key)

    if obj is None:
        raise HTTPException(404, "Объект не найден")

    return obj


def admin(user: User) -> None:
    if user.role != "admin":
        raise HTTPException(403, "Требуется роль admin")


def owner(user: User, owner_id: str) -> None:
    if user.role != "admin" and user.id != owner_id:
        raise HTTPException(403, "Нет доступа к объекту")
