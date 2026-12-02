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


async def deliver_once(client: httpx.AsyncClient, limit: int = 20) -> int:
    fault = await take_fault("webhook", "POST", "batch", "before")

    if fault and fault["action"] == "delay":
        await asyncio.sleep(fault["delay_ms"] / 1000)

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

        deliveries = records.all()

        if not deliveries:
            return 0

        for delivery, event, sub in deliveries:
            raw = json.dumps(
                envelope(event),
                ensure_ascii=False,
                sort_keys=True,
                separators=(",", ":"),
            ).encode()
            signature = hmac.new(sub.secret.encode(), raw, hashlib.sha256).hexdigest()
            copies = 2 if fault and fault["action"] == "duplicate_webhook" else 1

            for _ in range(copies):
                delivery.attempts += 1

                try:
                    if fault and fault["action"] in ("500", "503"):
                        raise httpx.ConnectError("Simulated delivery failure")

                    response = await client.post(
                        sub.url,
                        content=raw,
                        headers={
                            "Content-Type": "application/json",
                            "X-Webhook-Signature": f"sha256={signature}",
                            "X-Event-ID": event.id,
                        },
                    )

                    delivery.last_status = response.status_code
                    delivery.last_error = None
                    delivery.delivered = 200 <= response.status_code < 300
                except httpx.HTTPError as error:
                    delivery.last_status = None
                    delivery.last_error = type(error).__name__
                    delivery.delivered = False

            delivery.next_attempt = timestamp + timedelta(
                seconds=2 ** min(delivery.attempts, 8),
            )

        return len(deliveries)


async def main() -> None:
    logging.basicConfig(level=logging.INFO)

    async with httpx.AsyncClient(
        timeout=5,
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
