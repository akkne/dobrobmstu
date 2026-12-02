from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import or_, select

from app.infrastructure.clock import now
from app.infrastructure.common import Limit, Offset, require, row, uid
from app.infrastructure.database import DB, lock
from app.infrastructure.idempotency import execute
from app.modules.auth.models import Group, User
from app.modules.auth.service import Actor
from app.modules.messenger.models import Message, Receipt
from app.modules.messenger.schemas import MessageIn, MessageList, MessageOut, ReadOut

router = APIRouter(prefix="/messenger", tags=["messenger"])


def visible(user: User, obj: Message) -> bool:
    return (
        user.role == "admin"
        or user.id in (obj.sender_id, obj.recipient_id)
        or (obj.group_id is not None and obj.group_id == user.group_id)
    )


@router.post("/messages", status_code=201, response_model=MessageOut)
async def send(body: MessageIn, request: Request, session: DB, user: Actor) -> dict:
    async def action() -> dict:
        if body.recipient_id is not None:
            await require(session, User, body.recipient_id)

        if body.group_id is not None:
            await require(session, Group, body.group_id)

            if user.role == "student" and body.group_id != user.group_id:
                raise HTTPException(403, "Нет доступа к каналу другой группы")

        obj = Message(
            id=uid(),
            sender_id=user.id,
            **body.model_dump(),
            sent_at=await now(session),
        )
        session.add(obj)
        await session.flush()

        return row(obj)

    return await execute(session, request, user, body.model_dump(), action)


@router.get("/messages", response_model=MessageList)
async def messages(
    session: DB,
    user: Actor,
    limit: Limit = 100,
    offset: Offset = 0,
) -> dict:
    stmt = select(Message)

    if user.role != "admin":
        conditions = [Message.sender_id == user.id, Message.recipient_id == user.id]

        if user.group_id:
            conditions.append(Message.group_id == user.group_id)

        stmt = stmt.where(or_(*conditions))

    query = stmt.order_by(Message.sent_at, Message.id).limit(limit).offset(offset)

    records = await session.scalars(query)

    items = records.all()
    query = select(Receipt).where(Receipt.message_id.in_([x.id for x in items]))

    records = await session.scalars(query)

    receipts = records.all()
    by_message: dict[str, list[dict]] = {}

    for r in receipts:
        by_message.setdefault(r.message_id, []).append(row(r))

    return {
        "messages": [{**row(x), "read_by": by_message.get(x.id, [])} for x in items],
        "offset": offset,
    }


@router.post("/messages/{message_id}/read", response_model=ReadOut)
async def read(message_id: str, request: Request, session: DB, user: Actor) -> dict:
    async def action() -> dict:
        obj = await require(session, Message, message_id)

        if not visible(user, obj):
            raise HTTPException(403, "Нет доступа к сообщению")

        await lock(session, f"receipt:{message_id}:{user.id}")
        receipt = await session.get(Receipt, (message_id, user.id))

        changed = receipt is None

        if not receipt:
            receipt = Receipt(
                message_id=message_id,
                user_id=user.id,
                read_at=await now(session),
            )
            session.add(receipt)

        return {"id": message_id, **row(receipt), "_changed": changed}

    return await execute(session, request, user, {}, action)
