from fastapi import APIRouter, Request
from sqlalchemy import select

from app.infrastructure.common import Limit, Offset, owner, require, row
from app.infrastructure.database import DB
from app.infrastructure.idempotency import execute
from app.modules.auth.service import Actor
from app.modules.bookings.models import Booking
from app.modules.bookings.schemas import BookingIn, BookingOut, Decision
from app.modules.bookings.service import create, decide

router = APIRouter(prefix="/bookings", tags=["bookings"])


@router.post("", response_model=BookingOut, status_code=201)
async def new_booking(
    body: BookingIn,
    request: Request,
    session: DB,
    user: Actor,
) -> dict:
    return await execute(
        session,
        request,
        user,
        body.model_dump(),
        lambda: create(session, user, body),
    )


@router.get("", response_model=list[BookingOut])
async def bookings(
    session: DB,
    user: Actor,
    status: str | None = None,
    limit: Limit = 100,
    offset: Offset = 0,
) -> list[dict]:
    stmt = select(Booking)

    if user.role != "admin":
        stmt = stmt.where(Booking.owner_id == user.id)
    if status:
        stmt = stmt.where(Booking.status == status)

    query = stmt.order_by(Booking.created_at, Booking.id).limit(limit).offset(offset)

    records = await session.scalars(query)

    return [row(x) for x in records.all()]


@router.get("/{booking_id}", response_model=BookingOut)
async def booking(booking_id: str, session: DB, user: Actor) -> dict:
    obj = await require(session, Booking, booking_id)

    owner(user, obj.owner_id)

    return row(obj)


@router.patch("/{booking_id}/status", response_model=BookingOut)
async def decision(
    booking_id: str,
    body: Decision,
    request: Request,
    session: DB,
    user: Actor,
) -> dict:
    return await execute(
        session,
        request,
        user,
        body.model_dump(),
        lambda: decide(session, user, booking_id, body.status),
    )
