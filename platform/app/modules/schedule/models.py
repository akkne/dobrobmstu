from datetime import date, datetime
from typing import Any

from sqlalchemy import Date, DateTime, ForeignKey
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base


class Building(Base):
    __tablename__ = "buildings"

    id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]
    address: Mapped[str]


class Floor(Base):
    __tablename__ = "floors"

    id: Mapped[str] = mapped_column(primary_key=True)
    building_id: Mapped[str] = mapped_column(ForeignKey("buildings.id"))
    number: Mapped[int]


class Room(Base):
    __tablename__ = "rooms"

    id: Mapped[str] = mapped_column(primary_key=True)
    number: Mapped[str]
    floor_id: Mapped[str] = mapped_column(ForeignKey("floors.id"))

    capacity: Mapped[int]
    equipment: Mapped[list[str]] = mapped_column(JSONB)

    geometry: Mapped[dict[str, Any]] = mapped_column(JSONB)


class Subject(Base):
    __tablename__ = "subjects"

    id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]


class Week(Base):
    __tablename__ = "weeks"

    id: Mapped[str] = mapped_column(primary_key=True)
    number: Mapped[int]
    start: Mapped[date] = mapped_column(Date)
    parity: Mapped[str]


class Lesson(Base):
    __tablename__ = "lessons"

    id: Mapped[str] = mapped_column(primary_key=True)
    subject_id: Mapped[str] = mapped_column(ForeignKey("subjects.id"))
    teacher_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    room_id: Mapped[str] = mapped_column(ForeignKey("rooms.id"), index=True)
    week_id: Mapped[str] = mapped_column(ForeignKey("weeks.id"))

    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

    kind: Mapped[str]
    status: Mapped[str]
    version: Mapped[int] = mapped_column(default=1)

    changes: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)


class LessonGroup(Base):
    __tablename__ = "lesson_groups"

    lesson_id: Mapped[str] = mapped_column(ForeignKey("lessons.id"), primary_key=True)
    group_id: Mapped[str] = mapped_column(ForeignKey("groups.id"), primary_key=True)
