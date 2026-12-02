from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.clock import now
from app.infrastructure.common import admin, owner, require, row, uid
from app.infrastructure.database import lock
from app.infrastructure.events import emit
from app.modules.auth.models import User
from app.modules.bookings.models import Booking
from app.modules.bookings.schemas import BookingIn
from app.modules.schedule.models import Lesson, LessonGroup, Room


async def permission(
    session: AsyncSession,
    user: User,
    lesson_id: str | None,
) -> Lesson | None:
    if lesson_id is None:
        return None

    lesson = await require(session, Lesson, lesson_id)

    if user.role != "admin" and (
        user.role != "teacher" or lesson.teacher_id != user.id
    ):
        raise HTTPException(
            403,
            "Перенос доступен преподавателю своего занятия или администратору",
        )

    if lesson.status == "cancelled":
        raise HTTPException(409, "Занятие отменено")

    return lesson


async def create(session: AsyncSession, user: User, body: BookingIn) -> dict:
    await require(session, Room, body.room_id)
    await permission(session, user, body.lesson_id)

    if body.starts_at <= await now(session):
        raise HTTPException(422, "Нельзя подать заявку в прошлом")

    obj = Booking(
        id=uid(),
        owner_id=user.id,
        **body.model_dump(),
        status="pending",
        version=1,
        created_at=await now(session),
        original=None,
    )
    session.add(obj)
    await session.flush()
    event = await emit(
        session,
        f"bookings.{body.kind}.created",
        obj.id,
        obj.owner_id,
        1,
        row(obj),
    )

    return {**row(obj), "event_id": event}


async def available(
    session: AsyncSession,
    room_id: str,
    start: datetime,
    end: datetime,
    booking_id: str,
    lesson_id: str | None,
) -> None:
    lessons = select(Lesson.id).where(
        Lesson.room_id == room_id,
        Lesson.status != "cancelled",
        Lesson.starts_at < end,
        Lesson.ends_at > start,
    )

    if lesson_id is not None:
        lessons = lessons.where(Lesson.id != lesson_id)

    bookings = select(Booking.id).where(
        Booking.room_id == room_id,
        Booking.kind == "room",
        Booking.status == "approved",
        Booking.starts_at < end,
        Booking.ends_at > start,
        Booking.id != booking_id,
    )

    occupied = await session.scalar(lessons.limit(1))

    if not occupied:
        occupied = await session.scalar(bookings.limit(1))

    if occupied:
        raise HTTPException(409, "room_conflict: аудитория занята")


async def check_people(
    session: AsyncSession,
    lesson: Lesson,
    start: datetime,
    end: datetime,
) -> None:
    groups = select(LessonGroup.group_id).where(LessonGroup.lesson_id == lesson.id)
    group_lessons = select(LessonGroup.lesson_id).where(
        LessonGroup.group_id.in_(groups),
    )
    conflicts = select(Lesson.id).where(
        Lesson.id != lesson.id,
        Lesson.status != "cancelled",
        Lesson.starts_at < end,
        Lesson.ends_at > start,
        (Lesson.teacher_id == lesson.teacher_id) | Lesson.id.in_(group_lessons),
    )

    conflict = await session.scalar(conflicts.limit(1))

    if conflict:
        raise HTTPException(409, "schedule_conflict: занят преподаватель или группа")


async def decide(
    session: AsyncSession,
    user: User,
    booking_id: str,
    status: str,
) -> dict:
    query = select(Booking).where(Booking.id == booking_id).with_for_update()

    obj = await session.scalar(query)

    if obj is None:
        raise HTTPException(404, "Заявка не найдена")

    if status == "cancelled":
        owner(user, obj.owner_id)
    else:
        admin(user)

    if obj.status != "pending" and not (
        obj.status == "approved" and status == "cancelled"
    ):
        raise HTTPException(409, "Недопустимый переход статуса заявки")

    if status == "approved" or (status == "cancelled" and obj.status == "approved"):
        await lock(session, "schedule:approval")

        if status == "approved":
            original_user = await require(session, User, obj.owner_id)

            if not original_user.active:
                raise HTTPException(403, "Инициатор заблокирован")

            lesson = await permission(session, original_user, obj.lesson_id)

            if obj.starts_at <= await now(session):
                raise HTTPException(409, "Начало заявки уже прошло")

            await available(
                session,
                obj.room_id,
                obj.starts_at,
                obj.ends_at,
                obj.id,
                obj.lesson_id,
            )

            if lesson:
                await check_people(session, lesson, obj.starts_at, obj.ends_at)
                obj.original = {
                    "room_id": lesson.room_id,
                    "starts_at": lesson.starts_at.isoformat(),
                    "ends_at": lesson.ends_at.isoformat(),
                    "version": lesson.version,
                    "status": lesson.status,
                }
                lesson.changes = [*lesson.changes, obj.original]
                lesson.room_id, lesson.starts_at, lesson.ends_at = (
                    obj.room_id,
                    obj.starts_at,
                    obj.ends_at,
                )
                lesson.status, lesson.version = "moved", lesson.version + 1
        elif obj.lesson_id:
            lesson = await require(session, Lesson, obj.lesson_id)

            if not obj.original or lesson.version != obj.original["version"] + 1:
                raise HTTPException(409, "Занятие уже изменено после переноса")

            room_id = obj.original["room_id"]
            start = datetime.fromisoformat(obj.original["starts_at"])
            end = datetime.fromisoformat(obj.original["ends_at"])
            await available(session, room_id, start, end, obj.id, lesson.id)
            await check_people(session, lesson, start, end)
            lesson.changes = [*lesson.changes, {"cancelled_booking_id": obj.id}]
            lesson.room_id, lesson.starts_at, lesson.ends_at = room_id, start, end
            lesson.status, lesson.version = obj.original["status"], lesson.version + 1

    obj.status, obj.version = status, obj.version + 1
    await emit(
        session,
        "bookings.status_changed",
        obj.id,
        obj.owner_id,
        obj.version,
        row(obj),
    )
    event = await emit(
        session,
        f"bookings.{status}",
        obj.id,
        obj.owner_id,
        obj.version,
        row(obj),
    )

    return {**row(obj), "event_id": event}
