import asyncio
import hashlib
import hmac
import json
import logging
from datetime import timedelta

import httpx
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError

from app.infrastructure.clock import now
from app.infrastructure.database import Session, engine
from app.infrastructure.faults import take_fault
from app.infrastructure.models import Delivery, Event, Subscription
from app.infrastructure.network import target_addresses

logger = logging.getLogger(__name__)


def envelope(event: Event) -> dict:
    return {
        "event_id": event.id,
        "event_type": event.event_type,
        "occurred_at": event.occurred_at.isoformat(),
        "entity_id": event.entity_id,
        "version": event.version,
        "payload": event.payload,
    }


LEASE_SECONDS = 240


async def claim(
    limit: int, fault: dict | None
) -> list[tuple[str, str, bytes, str, str]]:
    async with Session.begin() as session:
        await session.execute(text("SELECT pg_advisory_xact_lock_shared(192001)"))

        timestamp = await now(session)
        if fault and fault["action"] == "reverse_webhooks":
            order = Event.sequence.desc()
        else:
            order = Event.sequence.asc()
        query = (
            select(Delivery, Event, Subscription)
            .join(
                Event,
                Event.id == Delivery.event_id,
            )
            .join(
                Subscription,
                Subscription.id == Delivery.subscription_id,
            )
            .where(
                Delivery.delivered.is_(False),
                Delivery.next_attempt <= timestamp,
                Subscription.active.is_(True),
            )
            .order_by(
                order,
                Delivery.id,
            )
            .limit(
                limit,
            )
            .with_for_update(
                of=Delivery,
                skip_locked=True,
            )
        )

        records = await session.execute(query)
        claimed = []

        for delivery, event, sub in records.all():
            raw = json.dumps(
                envelope(event),
                ensure_ascii=False,
                sort_keys=True,
                separators=(",", ":"),
            ).encode()
            signature = hmac.new(sub.secret.encode(), raw, hashlib.sha256).hexdigest()
            delivery.next_attempt = timestamp + timedelta(seconds=LEASE_SECONDS)
            claimed.append((delivery.id, sub.url, raw, signature, event.id))

        return claimed


async def send(
    client: httpx.AsyncClient,
    url: str,
    raw: bytes,
    signature: str,
    event_id: str,
    fault: dict | None,
) -> tuple[int | None, str | None]:
    try:
        addresses = await target_addresses(url)

        if not addresses:
            raise ValueError("Адрес назначения недоступен")

        if fault and fault["action"] in ("500", "503"):
            raise httpx.ConnectError("Simulated delivery failure")

        original = httpx.URL(url)

        async with asyncio.timeout(5):
            for index, address in enumerate(addresses):
                try:
                    response = await client.post(
                        original.copy_with(host=address),
                        content=raw,
                        headers={
                            "Host": original.netloc.decode("ascii"),
                            "Content-Type": "application/json",
                            "X-Webhook-Signature": f"sha256={signature}",
                            "X-Event-ID": event_id,
                            # Не переносим TLS-соединение между именами одного IP.
                            "Connection": "close",
                        },
                        extensions={"sni_hostname": original.raw_host.decode("ascii")},
                        follow_redirects=False,
                    )
                except (httpx.ConnectError, httpx.ConnectTimeout):
                    if index == len(addresses) - 1:
                        raise

                    continue

                break

        return response.status_code, None
    except (httpx.HTTPError, ValueError, TimeoutError) as error:
        return None, type(error).__name__


async def record(
    delivery_id: str, attempts: int, status: int | None, error: str | None
) -> None:
    async with Session.begin() as session:
        await session.execute(text("SELECT pg_advisory_xact_lock_shared(192001)"))

        delivery = await session.get(Delivery, delivery_id, with_for_update=True)

        if delivery is None:
            return

        timestamp = await now(session)
        delivery.attempts += attempts
        delivery.last_status = status
        delivery.last_error = error
        delivery.delivered = status is not None and 200 <= status < 300
        delivery.next_attempt = timestamp + timedelta(
            seconds=2 ** min(delivery.attempts, 8),
        )


async def deliver_once(client: httpx.AsyncClient, limit: int = 20) -> int:
    fault = await take_fault("webhook", "POST", "batch", "before")

    if fault and fault["action"] == "delay":
        await asyncio.sleep(fault["delay_ms"] / 1000)

    claimed = await claim(limit, fault)

    if not claimed:
        return 0

    copies = 2 if fault and fault["action"] == "duplicate_webhook" else 1

    for delivery_id, url, raw, signature, event_id in claimed:
        status = error = None

        for _ in range(copies):
            status, error = await send(client, url, raw, signature, event_id, fault)

        await record(delivery_id, copies, status, error)

    return len(claimed)


async def main() -> None:
    logging.basicConfig(level=logging.INFO)

    async with httpx.AsyncClient(
        timeout=5,
        http2=False,
        follow_redirects=False,
        trust_env=False,
    ) as client:
        try:
            while True:
                try:
                    count = await deliver_once(client)
                except (SQLAlchemyError, OSError):
                    logger.exception("Outbox iteration failed; will retry")
                    count = 0

                await asyncio.sleep(0.25 if count else 1)
        finally:
            await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
