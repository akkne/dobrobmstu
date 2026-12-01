from datetime import datetime
from typing import Any

from sqlalchemy import CheckConstraint, DateTime, ForeignKey
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (CheckConstraint("ends_at > starts_at"),)

    id: Mapped[str] = mapped_column(primary_key=True)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    kind: Mapped[str]
    lesson_id: Mapped[str | None] = mapped_column(ForeignKey("lessons.id"))
    room_id: Mapped[str] = mapped_column(ForeignKey("rooms.id"), index=True)

    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    status: Mapped[str]
    reason: Mapped[str]
    version: Mapped[int]

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    original: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
