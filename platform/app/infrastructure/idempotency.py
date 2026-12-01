import hashlib
import json
from collections.abc import Awaitable, Callable
from typing import Annotated, Any

from fastapi import Header, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.clock import now
from app.infrastructure.common import uid
from app.infrastructure.database import lock
from app.infrastructure.models import Audit, Idempotency
from app.modules.auth.models import User


async def write_headers(
    request: Request,
    idempotency_key: Annotated[
        str | None, Header(alias="Idempotency-Key", min_length=1, max_length=200)
    ] = None,
    correlation_id: Annotated[
        str | None, Header(alias="X-Correlation-ID", max_length=200)
    ] = None,
) -> None:
    request.state.idempotency_key = idempotency_key
    request.state.correlation_id = correlation_id


async def execute(
    session: AsyncSession,
    request: Request,
    user: User,
    body: Any,
    action: Callable[[], Awaitable[dict]],
) -> dict:
    operation = f"{request.method} {request.url.path}"
    key = request.state.idempotency_key

    if key is not None and not key.strip():
        raise HTTPException(422, "Idempotency-Key: от 1 до 200 символов")

    if key:
        encoded = json.dumps(
            jsonable_encoder(body),
            sort_keys=True,
            ensure_ascii=False,
            separators=(",", ":"),
        )
        digest = hashlib.sha256(encoded.encode()).hexdigest()
        await lock(session, f"idempotency:{user.id}:{operation}:{key}")
        saved = await session.get(Idempotency, (user.id, operation, key))

        if saved:
            if saved.digest != digest:
                raise HTTPException(
                    409,
                    "idempotency_key_reused: изменилось содержимое запроса",
                )

            return saved.response

    raw_result = await action()
    changed = raw_result.pop("_changed", True)
    result = jsonable_encoder(raw_result)
    session.add(
        Audit(
            id=uid(),
            operation=operation,
            service=request.url.path.split("/")[1],
            actor=user.id,
            entity_id=str(result.get("id", user.id)),
            occurred_at=await now(session),
            result="success" if changed else "no_change",
            correlation_id=request.state.correlation_id or None,
            event_id=result.get("event_id"),
            idempotency_key=key,
        ),
    )

    if key:
        session.add(
            Idempotency(
                user_id=user.id,
                operation=operation,
                key=key,
                digest=digest,
                response=result,
            ),
        )

    await session.commit()

    return result
