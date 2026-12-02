from datetime import datetime
from typing import Literal, Self

from pydantic import AwareDatetime, BaseModel, Field, model_validator

from app.infrastructure.common import Input


class BookingIn(Input):
    kind: Literal["room", "transfer"] = "room"
    lesson_id: str | None = None
    room_id: str

    starts_at: AwareDatetime
    ends_at: AwareDatetime

    reason: str = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def valid(self) -> Self:
        if self.ends_at <= self.starts_at:
            raise ValueError("Конец должен быть позже начала")

        if (self.kind == "transfer") != (self.lesson_id is not None):
            raise ValueError("lesson_id обязателен только для переноса")

        return self


class Decision(Input):
    status: Literal["approved", "rejected", "cancelled"]


class BookingOut(BaseModel):
    id: str
    owner_id: str
    kind: str
    lesson_id: str | None
    room_id: str

    starts_at: datetime
    ends_at: datetime
    status: str

    reason: str
    version: int
    created_at: datetime

    original: dict | None
    event_id: str | None = None
