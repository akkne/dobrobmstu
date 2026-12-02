from datetime import datetime

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from app.infrastructure.common import Limit, Offset, row
from app.infrastructure.database import DB
from app.infrastructure.models import Setting
from app.modules.auth.models import Group, User
from app.modules.auth.service import Actor
from app.modules.bookings.models import Booking
from app.modules.schedule.models import (
    Building,
    Floor,
    Lesson,
    LessonGroup,
    Room,
    Subject,
    Week,
)
from app.modules.schedule.schemas import (
    BuildingOut,
    CampusOut,
    FloorOut,
    GroupOut,
    LessonOut,
    PersonOut,
    ReservationOut,
    RoomOut,
    WeekOut,
)

router = APIRouter(prefix="/schedule", tags=["schedule"])


@router.get("/groups", response_model=list[GroupOut])
async def groups(
    session: DB,
    user: Actor,
    limit: Limit = 100,
    offset: Offset = 0,
) -> list[dict]:
    query = select(Group).order_by(Group.id).limit(limit).offset(offset)

    records = await session.scalars(query)

    return [row(x) for x in records.all()]


@router.get("/students", response_model=list[PersonOut])
async def students(
    session: DB,
    user: Actor,
    group_id: str | None = None,
    limit: Limit = 100,
    offset: Offset = 0,
) -> list[dict]:
    stmt = select(User).where(User.role == "student")

    if user.role == "student":
        stmt = stmt.where(User.id == user.id)
    if group_id:
        stmt = stmt.where(User.group_id == group_id)

    query = stmt.order_by(User.id).limit(limit).offset(offset)

    records = await session.scalars(query)

    return [row(x, ("password_hash", "username", "active")) for x in records.all()]


@router.get("/teachers", response_model=list[PersonOut])
async def teachers(
    session: DB,
    user: Actor,
    limit: Limit = 100,
    offset: Offset = 0,
) -> list[dict]:
    query = (
        select(User)
        .where(
            User.role == "teacher",
        )
        .order_by(
            User.id,
        )
        .limit(
            limit,
        )
        .offset(
            offset,
        )
    )

    records = await session.scalars(query)

    return [row(x, ("password_hash", "username", "active")) for x in records.all()]


@router.get("/buildings", response_model=list[BuildingOut])
async def buildings(session: DB, user: Actor) -> list[dict]:
    query = select(Building).order_by(Building.id)

    records = await session.scalars(query)

    return [row(x) for x in records.all()]


@router.get("/floors", response_model=list[FloorOut])
async def floors(
    session: DB,
    user: Actor,
    building_id: str | None = None,
) -> list[dict]:
    stmt = select(Floor)

    if building_id:
        stmt = stmt.where(Floor.building_id == building_id)

    query = stmt.order_by(Floor.id)

    records = await session.scalars(query)

    return [row(x) for x in records.all()]


@router.get("/rooms", response_model=list[RoomOut])
async def rooms(
    session: DB,
    user: Actor,
    floor_id: str | None = None,
    limit: Limit = 100,
    offset: Offset = 0,
) -> list[dict]:
    stmt = select(Room)

    if floor_id:
        stmt = stmt.where(Room.floor_id == floor_id)

    query = stmt.order_by(Room.id).limit(limit).offset(offset)

    records = await session.scalars(query)

    return [row(x) for x in records.all()]


@router.get("/subjects", response_model=list[GroupOut])
async def subjects(session: DB, user: Actor) -> list[dict]:
    query = select(Subject).order_by(Subject.id)

    records = await session.scalars(query)

    return [row(x) for x in records.all()]


@router.get("/weeks", response_model=list[WeekOut])
async def weeks(session: DB, user: Actor) -> list[dict]:
    query = select(Week).order_by(Week.number)

    records = await session.scalars(query)

    return [row(x) for x in records.all()]


@router.get("/lesson-types")
async def kinds(user: Actor) -> list[str]:
    return ["lecture", "practice", "lab"]


@router.get("/lessons", response_model=list[LessonOut])
async def lessons(
    session: DB,
    user: Actor,
    group_id: str | None = None,
    teacher_id: str | None = None,
    room_id: str | None = None,
    from_date: datetime | None = None,
    to_date: datetime | None = None,
    limit: Limit = 100,
    offset: Offset = 0,
) -> list[dict]:
    for value in (from_date, to_date):
        if value and value.tzinfo is None:
            raise HTTPException(422, "Дата должна содержать часовой пояс")

    stmt = select(Lesson)

    if group_id:
        stmt = stmt.where(
            Lesson.id.in_(
                select(LessonGroup.lesson_id).where(LessonGroup.group_id == group_id),
            ),
        )
    if teacher_id:
        stmt = stmt.where(Lesson.teacher_id == teacher_id)
    if room_id:
        stmt = stmt.where(Lesson.room_id == room_id)
    if from_date:
        stmt = stmt.where(Lesson.ends_at > from_date)
    if to_date:
        stmt = stmt.where(Lesson.starts_at < to_date)

    query = stmt.order_by(Lesson.starts_at, Lesson.id).limit(limit).offset(offset)

    records = await session.scalars(query)

    result = records.all()
    query = select(LessonGroup).where(LessonGroup.lesson_id.in_([x.id for x in result]))

    associations = await session.scalars(query)

    group_map: dict[str, list[str]] = {}

    for link in associations:
        group_map.setdefault(link.lesson_id, []).append(link.group_id)

    return [{**row(x), "group_ids": sorted(group_map.get(x.id, []))} for x in result]


@router.get("/maps", response_model=CampusOut)
async def campus(session: DB, user: Actor) -> dict:
    value = await session.get(Setting, "campus")

    return value.value if value else {}


@router.get("/reservations", response_model=list[ReservationOut])
async def reservations(
    session: DB,
    user: Actor,
    room_id: str | None = None,
    limit: Limit = 100,
    offset: Offset = 0,
) -> list[dict]:
    stmt = select(Booking).where(Booking.kind == "room", Booking.status == "approved")

    if room_id:
        stmt = stmt.where(Booking.room_id == room_id)

    query = stmt.order_by(Booking.starts_at, Booking.id).limit(limit).offset(offset)

    records = await session.scalars(query)

    items = records.all()

    return [
        {
            "id": x.id,
            "room_id": x.room_id,
            "starts_at": x.starts_at,
            "ends_at": x.ends_at,
        }
        for x in items
    ]
