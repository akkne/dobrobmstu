import hmac
from datetime import timedelta
from typing import Annotated, Literal

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import AwareDatetime, Field
from sqlalchemy import delete, func, select, text

from app.config import settings
from app.infrastructure.clock import now
from app.infrastructure.common import Input, Limit, Offset, require, row, uid
from app.infrastructure.database import DB, Base, Session, lock
from app.infrastructure.faults import FaultIn
from app.infrastructure.models import (
    Audit,
    Delivery,
    Event,
    Fault,
    Setting,
    Subscription,
)
from app.infrastructure.outbox import deliver_once, envelope
from app.modules.auth.service import password_hash
from app.testing.seed import load, seed
from app.testing.snapshot import Identifier, fingerprint, normalized, validate


async def authorize(
    key: Annotated[str | None, Header(alias="X-Organizer-Key")] = None,
) -> None:
    if (
        not settings.organizer_key
        or not key
        or not hmac.compare_digest(key, settings.organizer_key)
    ):
        raise HTTPException(403, "Служебный доступ запрещен")


app = FastAPI(
    title="Волга.ТОП: служебный API организаторов",
    version="1.1.0",
    dependencies=[Depends(authorize)],
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)


@app.get("/health")
async def health(session: DB) -> dict:
    await session.execute(text("SELECT 1"))

    return {"status": "ok"}


@app.get("/openapi.json")
async def openapi() -> dict:
    return app.openapi()


class Dataset(Input):
    size: Literal["small", "demo"] = "small"
    seed: int = 42


@app.post("/reset")
async def reset(body: Dataset) -> dict:
    async with Session.begin() as session:
        await session.execute(text("SELECT pg_advisory_xact_lock(192001)"))

        tables = ", ".join(f'"{t.name}"' for t in Base.metadata.sorted_tables)
        await session.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))

        await seed(session, body.size, body.seed)
        session.add(
            Audit(
                id=uid(),
                operation="reset",
                service="organizer",
                actor="organizer",
                entity_id="platform",
                occurred_at=await now(session),
                result="success",
                correlation_id=None,
                event_id=None,
                idempotency_key=None,
            ),
        )

    return {"status": "reset", **body.model_dump()}


@app.post("/datasets/load")
async def load_dataset(body: Dataset, session: DB) -> dict:
    await seed(session, body.size, body.seed)
    marker = await session.get(Setting, "initialized")

    return marker.value


class SnapshotIn(Input):
    id: Identifier
    version: str = Field(min_length=1, max_length=50, pattern=r"^[A-Za-z0-9_.-]+$")
    data: dict = Field(
        description="Native snapshot: contracts/native-snapshot.schema.json"
    )


@app.post("/snapshots/import")
async def import_snapshot(body: SnapshotIn) -> dict:
    errors = validate(body.data)

    if errors:
        raise HTTPException(422, {"errors": errors})

    digest = fingerprint(body.data)
    data = normalized(body.data)
    hashed = password_hash("volga-demo")

    for user in data["users"]:
        user["password_hash"] = hashed

    metadata = {
        "snapshot_id": body.id,
        "version": body.version,
        "digest": digest,
        "synthetic": True,
    }

    async with Session.begin() as session:
        await session.execute(text("SELECT pg_advisory_xact_lock(192001)"))

        tables = ", ".join(f'"{t.name}"' for t in Base.metadata.sorted_tables)
        await session.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))

        await load(session, data, metadata)
        session.add(
            Audit(
                id=uid(),
                operation="snapshots.import",
                service="organizer",
                actor="organizer",
                entity_id=body.id,
                occurred_at=await now(session),
                result="success",
                correlation_id=None,
                event_id=None,
                idempotency_key=None,
            ),
        )

    return {"status": "imported", **metadata}


class ClockIn(Input):
    mode: Literal["system", "fixed", "advance"]
    fixed: AwareDatetime | None = None
    seconds: int = Field(default=0, ge=0, le=31536000)


@app.get("/clock")
async def clock(session: DB) -> dict:
    cfg = await session.get(Setting, "clock")

    return {
        "now": (await now(session)).isoformat(),
        "mode": "fixed" if cfg and cfg.value.get("fixed") else "system",
    }


@app.put("/clock")
async def set_clock(body: ClockIn, session: DB) -> dict:
    await lock(session, "clock")
    cfg = await session.get(Setting, "clock")

    current = await now(session)

    if body.mode == "fixed" and not body.fixed:
        raise HTTPException(422, "Нужно указать fixed с часовым поясом")

    if body.mode == "advance" and not (cfg and cfg.value.get("fixed")):
        raise HTTPException(409, "Сначала включите фиксированное время")

    if body.mode == "fixed":
        fixed = body.fixed
    else:
        fixed = current + timedelta(seconds=body.seconds)
    value = {"fixed": None if body.mode == "system" else fixed.isoformat()}

    if cfg:
        cfg.value = value
    else:
        session.add(Setting(key="clock", value=value))

    await session.flush()

    return {"now": (await now(session)).isoformat(), "mode": body.mode}


@app.post("/faults", status_code=201)
async def fault(body: FaultIn, session: DB) -> dict:
    await lock(session, "fault-rules")
    query = select(func.max(Fault.order))

    last_order = await session.scalar(query)

    order = (last_order) or 0
    obj = Fault(
        id=uid(),
        config=body.model_dump(),
        remaining=body.count,
        counter=0,
        order=order + 1,
    )
    session.add(obj)
    await session.flush()

    return row(obj)


@app.get("/faults")
async def faults(session: DB) -> list[dict]:
    query = select(Fault).order_by(Fault.order)

    records = await session.scalars(query)

    return [row(x) for x in records.all()]


@app.delete("/faults")
async def clear_faults(session: DB) -> dict:
    await session.execute(delete(Fault))

    return {"status": "cleared"}


@app.get("/audit")
async def audit(
    session: DB,
    operation: str | None = None,
    entity_id: str | None = None,
    limit: Limit = 100,
    offset: Offset = 0,
) -> list[dict]:
    stmt = select(Audit)

    if operation:
        stmt = stmt.where(Audit.operation == operation)
    if entity_id:
        stmt = stmt.where(Audit.entity_id == entity_id)

    query = stmt.order_by(Audit.occurred_at, Audit.id).limit(limit).offset(offset)

    records = await session.scalars(query)

    return [row(x) for x in records.all()]


@app.get("/events")
async def events(session: DB, limit: Limit = 100, offset: Offset = 0) -> list[dict]:
    query = (
        select(Event).order_by(Event.occurred_at, Event.id).limit(limit).offset(offset)
    )

    records = await session.scalars(query)

    return [envelope(x) for x in records.all()]


@app.get("/deliveries")
async def deliveries(session: DB, limit: Limit = 100, offset: Offset = 0) -> list[dict]:
    query = select(Delivery).order_by(Delivery.id).limit(limit).offset(offset)

    records = await session.scalars(query)

    return [row(x) for x in records.all()]


@app.post("/deliveries/flush")
async def flush() -> dict:
    async with httpx.AsyncClient(
        timeout=5,
        http2=False,
        follow_redirects=False,
        trust_env=False,
    ) as client:
        return {"processed": await deliver_once(client)}


class Replay(Input):
    event_id: str
    subscription_id: str


@app.post("/deliveries/replay")
async def replay(body: Replay, session: DB) -> dict:
    event = await require(session, Event, body.event_id)
    sub = await require(session, Subscription, body.subscription_id)
    await lock(session, f"replay:{event.id}:{sub.id}")
    query = (
        select(Delivery)
        .where(
            Delivery.event_id == event.id,
            Delivery.subscription_id == sub.id,
        )
        .with_for_update()
    )

    obj = await session.scalar(query)

    if not obj:
        obj = Delivery(id=uid(), event_id=event.id, subscription_id=sub.id, attempts=0)
        session.add(obj)

    obj.delivered, obj.next_attempt = False, await now(session)
    await session.flush()

    return row(obj)
