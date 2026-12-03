import asyncio
import hashlib
import hmac
import json
import time

import httpx
import pytest
from sqlalchemy import func, select

from app.infrastructure.database import Session, engine
from app.infrastructure.models import (
    Audit,
    Delivery,
    Event,
    Fault,
    Setting,
    Subscription,
)
from app.infrastructure.outbox import deliver_once
from app.modules.auth.models import User
from app.modules.bookings.models import Booking
from app.modules.messenger.models import Message
from app.modules.tickets.models import Ticket
from tests.test_services import BOOKING


@pytest.mark.parametrize(
    "path,body,model",
    [
        ("/bookings", BOOKING, Booking),
        ("/tickets", {"service_id": "it", "text": "Нет доступа"}, Ticket),
        (
            "/messenger/messages",
            {"recipient_id": "teacher-0001", "text": "Проверка повтора"},
            Message,
        ),
    ],
)
async def test_concurrent_idempotency(client, tokens, path, body, model):
    headers = {
        **tokens["student1"],
        "Idempotency-Key": "same-key",
        "X-Correlation-ID": "concurrent-test",
    }

    async with Session() as session:
        query = select(func.count()).select_from(model)

        before = await session.scalar(query)

    responses = await asyncio.gather(
        *(client.post(path, json=body, headers=headers) for _ in range(8)),
    )
    assert all(r.status_code == 201 for r in responses), [r.text for r in responses]
    assert all(r.json() == responses[0].json() for r in responses)

    different = {
        **body,
        "reason" if path == "/bookings" else "text": "Другое содержимое",
    }
    reply = await client.post(path, json=different, headers=headers)

    assert reply.status_code == 409

    async with Session() as session:
        query = select(func.count()).select_from(model)

        stored_count = await session.scalar(query)

        assert stored_count == before + 1

        query = select(Audit)

        records = await session.scalars(query)

        audits = records.all()
        assert len(audits) == 1 and audits[0].idempotency_key == "same-key"
        assert audits[0].correlation_id == "concurrent-test"

    await engine.dispose()
    replay = await client.post(path, json=body, headers=headers)

    assert replay.json() == responses[0].json()

    other = await client.post(
        path,
        json=body,
        headers={**tokens["student2"], "Idempotency-Key": "same-key"},
    )

    assert other.status_code == 201 and other.json()["id"] != responses[0].json()["id"]


async def test_response_loss_is_after_commit(client, organizer, tokens):
    rule = await organizer.post(
        "/faults",
        json={
            "service": "messenger",
            "method": "POST",
            "operation": "/messenger/messages",
            "stage": "after",
            "action": "lose_response",
        },
    )

    assert rule.status_code == 201, rule.text

    headers = {**tokens["student1"], "Idempotency-Key": "lost-response"}
    body = {"recipient_id": "teacher-0001", "text": "Доставлено, ответ потерян"}
    reply = await client.post("/messenger/messages", json=body, headers=headers)

    assert reply.status_code == 504

    async with Session() as session:
        query = (
            select(func.count())
            .select_from(
                Message,
            )
            .where(
                Message.text == body["text"],
            )
        )

        stored_count = await session.scalar(query)

        assert stored_count == 1

    reply = await client.post("/messenger/messages", json=body, headers=headers)

    assert reply.status_code == 201

    reply = await organizer.get("/audit")

    records = reply.json()
    assert len(records) == 1 and records[0]["idempotency_key"] == "lost-response"


async def test_deterministic_fault_sequence_and_delay(client, organizer, tokens):
    for action in ("503", "500", "delay"):
        reply = await organizer.post(
            "/faults",
            json={
                "service": "schedule",
                "operation": "/schedule/rooms",
                "method": "GET",
                "action": action,
                "delay_ms": 10,
            },
        )

        assert reply.status_code == 201

    headers = tokens["student1"]
    reply = await client.get("/schedule/groups", headers=headers)

    assert reply.status_code == 200

    codes = [
        (await client.get("/schedule/rooms", headers=headers)).status_code
        for _ in range(4)
    ]
    assert codes == [503, 500, 200, 200]

    reply = await organizer.get("/faults")

    rules = reply.json()
    assert [r["remaining"] for r in rules] == [0, 0, 0]

    reply = await organizer.post(
        "/faults",
        json={"service": "tickets", "action": "lose_response"},
    )

    assert reply.status_code == 422


async def test_seeded_fault_stream_survives_restart(client, organizer, tokens):
    body = {
        "service": "schedule",
        "method": "GET",
        "action": "503",
        "probability": 0.5,
        "count": 100,
        "seed": 73,
    }
    await organizer.post("/faults", json=body)

    async def run(count):
        return [
            (
                await client.get("/schedule/rooms", headers=tokens["student1"])
            ).status_code
            for _ in range(count)
        ]

    first = await run(5)
    await engine.dispose()
    first += await run(5)
    await organizer.delete("/faults")
    await organizer.post("/faults", json=body)
    assert first == await run(10)
    assert set(first) == {200, 503}


async def test_clock_expiration_and_system_reset(client, organizer, tokens):
    reply = await organizer.get("/clock")

    before = reply.json()
    assert before["mode"] == "fixed"

    reply = await organizer.put(
        "/clock",
        json={"mode": "advance", "seconds": 13 * 3600},
    )

    assert reply.status_code == 200

    reply = await client.get("/auth/me", headers=tokens["student1"])

    assert reply.status_code == 401

    reply = await organizer.put("/clock", json={"mode": "system"})

    assert reply.status_code == 200

    reply = await organizer.get("/clock")

    assert reply.json()["mode"] == "system"

    reply = await organizer.put("/clock", json={"mode": "advance", "seconds": 1})

    assert reply.status_code == 409

    reply = await organizer.put(
        "/clock",
        json={"mode": "fixed", "fixed": "2026-09-01T00:00:00"},
    )

    assert reply.status_code == 422


async def test_approval_rechecks_requester_permission(client, tokens):
    reply = await client.post("/bookings", json=BOOKING, headers=tokens["student1"])

    obj = reply.json()

    async with Session.begin() as session:
        user = await session.get(User, "student-0001")

        user.active = False

    reply = await client.patch(
        f"/bookings/{obj['id']}/status",
        json={"status": "approved"},
        headers=tokens["admin1"],
    )

    assert reply.status_code == 403

    async with Session() as session:
        stored = await session.get(Booking, obj["id"])

        assert stored.status == "pending"


async def register(client, headers):
    response = await client.post(
        "/webhooks",
        json={
            "url": "http://127.0.0.1/events",
            "secret": "synthetic-webhook-secret-12345",
        },
        headers=headers,
    )

    assert response.status_code == 201, response.text
    assert "secret" not in response.json()

    return response.json()["id"]


async def test_webhook_retry_signature_restart_and_replay(client, organizer, tokens):
    sid = await register(client, tokens["student1"])
    reply = await client.post(
        "/tickets",
        json={"service_id": "it", "text": "Проверка события"},
        headers=tokens["student1"],
    )

    ticket = reply.json()
    received = []

    def receiver(request):
        raw = request.content
        expected = (
            "sha256="
            + hmac.new(
                b"synthetic-webhook-secret-12345",
                raw,
                hashlib.sha256,
            ).hexdigest()
        )
        assert hmac.compare_digest(request.headers["X-Webhook-Signature"], expected)

        received.append(raw)

        return httpx.Response(503 if len(received) == 1 else 204)

    async with httpx.AsyncClient(transport=httpx.MockTransport(receiver)) as target:
        assert await deliver_once(target) == 1

        reply = await organizer.get("/deliveries")

        records = reply.json()
        assert records[0]["attempts"] == 1 and not records[0]["delivered"]
        assert await deliver_once(target) == 0

        await engine.dispose()
        await organizer.put("/clock", json={"mode": "advance", "seconds": 3})
        assert await deliver_once(target) == 1
        assert received[0] == received[1]
        assert json.loads(received[1])["event_id"] == ticket["event_id"]

        replay = await organizer.post(
            "/deliveries/replay",
            json={"event_id": ticket["event_id"], "subscription_id": sid},
        )

        assert replay.status_code == 200, replay.text
        assert await deliver_once(target) == 1
        assert received[2] == received[0]

    reply = await organizer.get("/deliveries")

    records = reply.json()
    assert records[0]["attempts"] == 3 and records[0]["delivered"]


async def test_webhook_duplicates_and_reverse_order(client, organizer, tokens):
    await register(client, tokens["student1"])
    event_ids = []

    for i in range(3):
        response = await client.post(
            "/tickets",
            json={"service_id": "it", "text": f"Проверка {i}"},
            headers=tokens["student1"],
        )

        event_ids.append(response.json()["event_id"])

    captured = []

    def receiver(request):
        captured.append(json.loads(request.content)["event_id"])

        return httpx.Response(200)

    async with httpx.AsyncClient(transport=httpx.MockTransport(receiver)) as target:
        await organizer.post(
            "/faults",
            json={"service": "webhook", "action": "reverse_webhooks"},
        )
        assert await deliver_once(target) == 3
        assert captured == list(reversed(event_ids))

        reply = await client.post(
            "/tickets",
            json={"service_id": "it", "text": "Дубликат"},
            headers=tokens["student1"],
        )

        new_ticket = reply.json()
        await organizer.post(
            "/faults",
            json={"service": "webhook", "action": "duplicate_webhook"},
        )
        assert await deliver_once(target) == 1
        assert captured[-2:] == [new_ticket["event_id"]] * 2


async def test_webhook_scope_and_inactive_subscription(client, tokens):
    sid = await register(client, tokens["student2"])
    await client.post(
        "/tickets",
        json={"service_id": "it", "text": "Личное обращение"},
        headers=tokens["student1"],
    )

    async with Session() as session:
        query = select(func.count()).select_from(Delivery)

        stored_count = await session.scalar(query)

        assert stored_count == 0

    await client.post(
        "/tickets",
        json={"service_id": "it", "text": "Свое обращение"},
        headers=tokens["student2"],
    )
    reply = await client.delete(f"/webhooks/{sid}", headers=tokens["student1"])

    assert reply.status_code == 403

    reply = await client.delete(f"/webhooks/{sid}", headers=tokens["student2"])

    assert reply.status_code == 200

    async with httpx.AsyncClient(
        transport=httpx.MockTransport(
            lambda r: pytest.fail("inactive subscription delivered"),
        ),
    ) as target:
        assert await deliver_once(target) == 0


async def test_outbox_claim_does_not_block_reset_during_slow_delivery(
    client,
    organizer,
    tokens,
):
    await register(client, tokens["student1"])
    await client.post(
        "/tickets",
        json={"service_id": "it", "text": "Медленная доставка"},
        headers=tokens["student1"],
    )

    async def slow_receiver(request):
        await asyncio.sleep(2)

        return httpx.Response(200)

    async with httpx.AsyncClient(
        transport=httpx.MockTransport(slow_receiver),
    ) as target:
        delivery_task = asyncio.create_task(deliver_once(target))
        await asyncio.sleep(0.2)

        start = time.perf_counter()
        reply = await organizer.post("/reset", json={"size": "small", "seed": 42})
        elapsed = time.perf_counter() - start

        assert reply.status_code == 200, reply.text
        assert elapsed < 1.5

        await delivery_task


async def test_webhook_registration_rejects_private_target(client, tokens):
    reply = await client.post(
        "/webhooks",
        json={
            "url": "http://10.1.2.3/events",
            "secret": "synthetic-webhook-secret-12345",
        },
        headers=tokens["student1"],
    )

    assert reply.status_code == 422


async def test_webhook_delivery_skips_target_blocked_after_registration(
    client,
    tokens,
):
    sid = await register(client, tokens["student1"])
    await client.post(
        "/tickets",
        json={"service_id": "it", "text": "Проверка блокировки адреса"},
        headers=tokens["student1"],
    )

    async with Session.begin() as session:
        sub = await session.get(Subscription, sid)
        sub.url = "http://169.254.169.254/latest/meta-data/"

    async with httpx.AsyncClient(
        transport=httpx.MockTransport(
            lambda r: pytest.fail("blocked target delivered"),
        ),
    ) as target:
        assert await deliver_once(target) == 1

    async with Session() as session:
        query = select(Delivery).where(Delivery.subscription_id == sid)
        delivery = await session.scalar(query)

        assert not delivery.delivered
        assert delivery.last_error == "ValueError"


async def test_organizer_isolation_reset_and_reload(client, organizer, tokens):
    from app.organizer import app

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://service",
    ) as unauthorized:
        reply = await unauthorized.get("/health")

        assert reply.status_code == 403

        reply = await unauthorized.get("/openapi.json")

        assert reply.status_code == 403

        reply = await unauthorized.post("/reset", json={})

        assert reply.status_code == 403

    reply = await client.post("/reset", json={}, headers=tokens["admin1"])

    assert reply.status_code == 404

    await client.post(
        "/tickets",
        json={"service_id": "it", "text": "До сброса"},
        headers=tokens["student1"],
    )
    reply = await organizer.post("/reset", json={"size": "small", "seed": 44})

    assert reply.status_code == 200

    reply = await client.get("/auth/me", headers=tokens["student1"])

    assert reply.status_code == 401

    reply = await organizer.post("/datasets/load", json={"size": "demo"})

    assert reply.json()["seed"] == 44

    async with Session() as session:
        query = select(func.count()).select_from(Ticket)

        stored_count = await session.scalar(query)

        assert stored_count == 10

        query = select(func.count()).select_from(Event)

        stored_count = await session.scalar(query)

        assert stored_count == 0

        query = select(func.count()).select_from(Fault)

        stored_count = await session.scalar(query)

        assert stored_count == 0
        stored = await session.get(Setting, "clock")

        assert (stored) is None

    reply = await organizer.get("/audit")

    assert len(reply.json()) == 1


async def test_failure_before_write_leaves_no_changes(client, organizer, tokens):
    await organizer.post(
        "/faults",
        json={"service": "bookings", "method": "POST", "action": "503"},
    )
    reply = await client.post("/bookings", json=BOOKING, headers=tokens["student1"])

    assert reply.status_code == 503

    async with Session() as session:
        query = select(func.count()).select_from(Booking)

        stored_count = await session.scalar(query)

        assert stored_count == 1

        query = select(func.count()).select_from(Audit)

        stored_count = await session.scalar(query)

        assert stored_count == 0

        query = select(func.count()).select_from(Event)

        stored_count = await session.scalar(query)

        assert stored_count == 0


async def test_duplicate_reads_are_not_logged_as_changes(client, organizer, tokens):
    reply = await client.post(
        "/messenger/messages",
        json={"recipient_id": "student-0001", "text": "Чтение"},
        headers=tokens["teacher1"],
    )

    obj = reply.json()
    path = f"/messenger/messages/{obj['id']}/read"
    await asyncio.gather(
        *(client.post(path, headers=tokens["student1"]) for _ in range(4)),
    )
    reply = await organizer.get("/audit")

    audits = reply.json()
    assert (
        len(
            [
                r
                for r in audits
                if r["operation"].endswith("/read") and r["result"] == "success"
            ],
        )
        == 1
    )
    assert len([r for r in audits if r["result"] == "no_change"]) == 3


async def test_failed_request_does_not_reserve_key_and_unknown_fields_rejected(
    client,
    tokens,
):
    headers = {**tokens["student1"], "Idempotency-Key": "retry-after-error"}
    body = {"service_id": "missing", "text": "Обращение"}
    reply = await client.post("/tickets", json=body, headers=headers)

    assert reply.status_code == 404

    body["service_id"] = "it"
    reply = await client.post(
        "/tickets",
        json={**body, "unexpected": True},
        headers=headers,
    )

    assert reply.status_code == 422

    reply = await client.post("/tickets", json=body, headers=headers)

    assert reply.status_code == 201


async def test_blank_idempotency_key_only_rejects_writes(client, tokens):
    body = {"service_id": "it", "text": "Обращение"}
    headers = {**tokens["student1"], "Idempotency-Key": "   "}
    reply = await client.get("/tickets", headers=headers)

    assert reply.status_code == 200

    reply = await client.post("/tickets", json=body, headers=headers)

    assert reply.status_code == 422

    reply = await client.post("/tickets", json=body, headers={"Idempotency-Key": "   "})

    assert reply.status_code == 401
