from fastapi import APIRouter, HTTPException, Request
from pydantic import AnyHttpUrl, Field, field_validator
from sqlalchemy import select

from app.infrastructure.common import Input, owner, require, row, uid
from app.infrastructure.database import DB
from app.infrastructure.idempotency import execute
from app.infrastructure.models import Subscription
from app.infrastructure.network import blocked_target
from app.modules.auth.service import Actor

router = APIRouter(prefix="/webhooks", tags=["webhooks"])


class Registration(Input):
    url: AnyHttpUrl
    secret: str = Field(min_length=24, max_length=200)

    @field_validator("url")
    @classmethod
    def no_credentials(cls, url: AnyHttpUrl) -> AnyHttpUrl:
        if url.username or url.password or url.fragment:
            raise ValueError("URL не должен содержать учетные данные или fragment")

        return url


@router.post("", status_code=201)
async def register(
    body: Registration,
    request: Request,
    session: DB,
    user: Actor,
) -> dict:
    async def action() -> dict:
        if await blocked_target(str(body.url)):
            raise HTTPException(422, "Адрес назначения недоступен для webhook")

        sub = Subscription(
            id=uid(),
            owner_id=user.id,
            url=str(body.url),
            secret=body.secret,
            active=True,
        )
        session.add(sub)
        await session.flush()

        return row(sub, ("secret",))

    return await execute(session, request, user, body.model_dump(mode="json"), action)


@router.get("")
async def subscriptions(session: DB, user: Actor) -> list[dict]:
    query = (
        select(Subscription)
        .where(
            Subscription.owner_id == user.id,
        )
        .order_by(
            Subscription.id,
        )
    )

    records = await session.scalars(query)

    return [row(x, ("secret",)) for x in records.all()]


@router.delete("/{subscription_id}")
async def deactivate(
    subscription_id: str,
    request: Request,
    session: DB,
    user: Actor,
) -> dict:
    async def action() -> dict:
        sub = await require(session, Subscription, subscription_id)

        owner(user, sub.owner_id)
        changed = sub.active
        sub.active = False

        return {**row(sub, ("secret",)), "_changed": changed}

    return await execute(session, request, user, {}, action)
