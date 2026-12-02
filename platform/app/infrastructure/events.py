from fastapi.encoders import jsonable_encoder
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.clock import now
from app.infrastructure.common import uid
from app.infrastructure.models import Delivery, Event, Subscription
from app.modules.auth.models import User


async def emit(
    session: AsyncSession,
    event_type: str,
    entity_id: str,
    owner_id: str,
    version: int,
    payload: dict,
) -> str:
    timestamp = await now(session)
    event = Event(
        id=uid(),
        event_type=event_type,
        occurred_at=timestamp,
        entity_id=entity_id,
        owner_id=owner_id,
        version=version,
        payload=jsonable_encoder(payload),
    )
    session.add(event)
    await session.flush()
    query = (
        select(Subscription)
        .join(
            User,
            User.id == Subscription.owner_id,
        )
        .where(
            Subscription.active.is_(True),
            or_(Subscription.owner_id == owner_id, User.role == "admin"),
        )
    )

    subscribers = await session.scalars(query)

    for sub in subscribers:
        session.add(
            Delivery(
                id=uid(),
                event_id=event.id,
                subscription_id=sub.id,
                attempts=0,
                delivered=False,
                next_attempt=timestamp,
            ),
        )

    return event.id
