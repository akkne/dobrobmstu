from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    DateTime,
    ForeignKey,
    Identity,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base


class Setting(Base):
    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(primary_key=True)
    value: Mapped[dict[str, Any]] = mapped_column(JSONB)


class Idempotency(Base):
    __tablename__ = "idempotency"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), primary_key=True)
    operation: Mapped[str] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(200), primary_key=True)
    digest: Mapped[str]
    response: Mapped[dict[str, Any]] = mapped_column(JSONB)


class Audit(Base):
    __tablename__ = "audit"

    id: Mapped[str] = mapped_column(primary_key=True)
    operation: Mapped[str] = mapped_column(index=True)
    service: Mapped[str]
    actor: Mapped[str]
    entity_id: Mapped[str] = mapped_column(index=True)

    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    result: Mapped[str]

    correlation_id: Mapped[str | None]
    event_id: Mapped[str | None]
    idempotency_key: Mapped[str | None]


class Subscription(Base):
    __tablename__ = "webhooks"

    id: Mapped[str] = mapped_column(primary_key=True)
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)

    url: Mapped[str]
    secret: Mapped[str]
    active: Mapped[bool] = mapped_column(default=True)


class Event(Base):
    __tablename__ = "events"

    sequence: Mapped[int] = mapped_column(BigInteger, Identity(), unique=True)
    id: Mapped[str] = mapped_column(primary_key=True)
    event_type: Mapped[str]
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    entity_id: Mapped[str]
    version: Mapped[int]
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id"))

    payload: Mapped[dict[str, Any]] = mapped_column(JSONB)


class Delivery(Base):
    __tablename__ = "deliveries"
    __table_args__ = (UniqueConstraint("event_id", "subscription_id"),)

    id: Mapped[str] = mapped_column(primary_key=True)
    event_id: Mapped[str] = mapped_column(ForeignKey("events.id"))
    subscription_id: Mapped[str] = mapped_column(ForeignKey("webhooks.id"))

    attempts: Mapped[int] = mapped_column(default=0)
    delivered: Mapped[bool] = mapped_column(default=False)
    next_attempt: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)

    last_status: Mapped[int | None]
    last_error: Mapped[str | None]


class Fault(Base):
    __tablename__ = "faults"

    id: Mapped[str] = mapped_column(primary_key=True)
    config: Mapped[dict[str, Any]] = mapped_column(JSONB)

    remaining: Mapped[int]
    counter: Mapped[int] = mapped_column(default=0)
    order: Mapped[int] = mapped_column(index=True)
