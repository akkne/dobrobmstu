import json
from datetime import datetime
from uuid import NAMESPACE_URL, UUID, uuid5

from aiokafka import AIOKafkaProducer


class Events:
    def __init__(self, producer: AIOKafkaProducer) -> None:
        self.producer = producer

    async def publish(
        self,
        recipient: UUID,
        identity: str,
        kind: str,
        text: str,
        expires: datetime,
        *,
        scheduled: datetime | None = None,
        group: str | None = None,
        lead: int | None = None,
        source: str | None = None,
        version: int = 0,
        removed_start: datetime | None = None,
    ) -> None:
        event_id = str(uuid5(NAMESPACE_URL, f"bmstu/{recipient}/{identity}"))
        body = {
            "eventId": event_id,
            "recipientId": str(recipient),
            "type": kind,
            "text": text,
            "expiresAt": expires.isoformat(),
            "scheduledAt": scheduled.isoformat() if scheduled else None,
            "group": group,
            "defaultLeadMinutes": lead,
            "sourceRef": source,
            "version": version,
            "removedStart": removed_start.isoformat() if removed_start else None,
        }
        await self.producer.send_and_wait(
            "notifications.events.v1",
            key=recipient.bytes,
            value=json.dumps(body, ensure_ascii=False).encode(),
        )
