from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import select

from app.infrastructure.clock import now
from app.infrastructure.common import Limit, Offset, admin, owner, require, row, uid
from app.infrastructure.database import DB
from app.infrastructure.events import emit
from app.infrastructure.idempotency import execute
from app.modules.auth.service import Actor
from app.modules.schedule.models import Room
from app.modules.tickets.models import Service, Ticket
from app.modules.tickets.schemas import ServiceOut, Status, TicketIn, TicketOut

router = APIRouter(prefix="/tickets", tags=["tickets"])


@router.get("/services", response_model=list[ServiceOut])
async def services(session: DB, user: Actor) -> list[dict]:
    query = select(Service).order_by(Service.id)

    records = await session.scalars(query)

    return [row(x) for x in records.all()]


@router.post("", status_code=201, response_model=TicketOut)
async def create(body: TicketIn, request: Request, session: DB, user: Actor) -> dict:
    async def action() -> dict:
        await require(session, Service, body.service_id)

        if body.room_id is not None:
            await require(session, Room, body.room_id)

        timestamp = await now(session)
        obj = Ticket(
            id=uid(),
            owner_id=user.id,
            **body.model_dump(),
            status="open",
            version=1,
            created_at=timestamp,
            history=[{"status": "open", "at": timestamp.isoformat(), "actor": user.id}],
        )
        session.add(obj)
        await session.flush()
        event = await emit(
            session,
            "tickets.created",
            obj.id,
            obj.owner_id,
            1,
            row(obj),
        )

        return {**row(obj), "event_id": event}

    return await execute(session, request, user, body.model_dump(), action)


@router.get("", response_model=list[TicketOut])
async def tickets(
    session: DB,
    user: Actor,
    room_id: str | None = None,
    status: str | None = None,
    limit: Limit = 100,
    offset: Offset = 0,
) -> list[dict]:
    stmt = select(Ticket)

    if user.role != "admin":
        stmt = stmt.where(Ticket.owner_id == user.id)
    if room_id:
        stmt = stmt.where(Ticket.room_id == room_id)
    if status:
        stmt = stmt.where(Ticket.status == status)

    query = stmt.order_by(Ticket.created_at, Ticket.id).limit(limit).offset(offset)

    records = await session.scalars(query)

    return [row(x) for x in records.all()]


@router.get("/{ticket_id}", response_model=TicketOut)
async def ticket(ticket_id: str, session: DB, user: Actor) -> dict:
    obj = await require(session, Ticket, ticket_id)

    owner(user, obj.owner_id)

    return row(obj)


@router.patch("/{ticket_id}/status", response_model=TicketOut)
async def update(
    ticket_id: str,
    body: Status,
    request: Request,
    session: DB,
    user: Actor,
) -> dict:
    admin(user)

    async def action() -> dict:
        query = select(Ticket).where(Ticket.id == ticket_id).with_for_update()

        obj = await session.scalar(query)

        if not obj:
            raise HTTPException(404, "Обращение не найдено")

        allowed = {
            "open": {"in_progress", "closed"},
            "in_progress": {"resolved", "open"},
            "resolved": {"closed", "in_progress"},
            "closed": set(),
        }

        if body.status not in allowed[obj.status]:
            raise HTTPException(409, "Недопустимый переход статуса")

        obj.status, obj.version = body.status, obj.version + 1
        obj.history = [
            *obj.history,
            {
                "status": obj.status,
                "at": (await now(session)).isoformat(),
                "actor": user.id,
            },
        ]
        event = await emit(
            session,
            "tickets.status_changed",
            obj.id,
            obj.owner_id,
            obj.version,
            row(obj),
        )

        return {**row(obj), "event_id": event}

    return await execute(session, request, user, body.model_dump(), action)
