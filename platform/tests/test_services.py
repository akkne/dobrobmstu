import asyncio

import pytest
from sqlalchemy import func, select

from app.infrastructure.database import Session
from app.infrastructure.models import Audit, Event
from app.modules.bookings.models import Booking
from app.modules.schedule.models import Lesson

BOOKING = {
    "room_id": "r-017",
    "starts_at": "2026-09-20T08:00:00+00:00",
    "ends_at": "2026-09-20T09:00:00+00:00",
    "reason": "Консультация",
}


async def test_booking_lifecycle_and_permissions(client, tokens):
    student, admin = tokens["student1"], tokens["admin1"]
    response = await client.post("/bookings", json=BOOKING, headers=student)

    assert response.status_code == 201, response.text

    obj = response.json()
    assert obj["status"] == "pending"

    path = f"/bookings/{obj['id']}/status"
    reply = await client.patch(path, json={"status": "approved"}, headers=student)

    assert reply.status_code == 403

    reply = await client.get(f"/bookings/{obj['id']}", headers=tokens["student2"])

    assert reply.status_code == 403

    reply = await client.patch(path, json={"status": "approved"}, headers=admin)

    assert reply.json()["status"] == "approved"

    reply = await client.post("/bookings", json=BOOKING, headers=student)

    rejected = reply.json()
    reply = await client.patch(
        f"/bookings/{rejected['id']}/status",
        json={"status": "rejected"},
        headers=admin,
    )

    assert reply.json()["status"] == "rejected"

    reply = await client.post("/bookings", json=BOOKING, headers=student)

    cancelled = reply.json()
    reply = await client.patch(
        f"/bookings/{cancelled['id']}/status",
        json={"status": "cancelled"},
        headers=student,
    )

    assert reply.json()["status"] == "cancelled"


async def test_concurrent_room_approvals(client, tokens):
    admin = tokens["admin1"]
    created = [
        await client.post("/bookings", json=BOOKING, headers=tokens["student1"])
        for _ in range(2)
    ]
    results = await asyncio.gather(
        *(
            client.patch(
                f"/bookings/{r.json()['id']}/status",
                json={"status": "approved"},
                headers=admin,
            )
            for r in created
        ),
    )
    assert sorted(r.status_code for r in results) == [200, 409]

    async with Session() as session:
        query = (
            select(func.count())
            .select_from(
                Booking,
            )
            .where(
                Booking.status == "approved",
            )
        )

        stored_count = await session.scalar(query)

        assert stored_count == 1

        query = (
            select(func.count())
            .select_from(
                Event,
            )
            .where(
                Event.event_type == "bookings.approved",
            )
        )

        stored_count = await session.scalar(query)

        assert stored_count == 1

        query = (
            select(func.count())
            .select_from(
                Audit,
            )
            .where(
                Audit.operation.like("PATCH%"),
            )
        )

        stored_count = await session.scalar(query)

        assert stored_count == 1


async def test_transfer_atomicity(client, tokens):
    async with Session() as session:
        lesson = await session.get(Lesson, "l-00-1-000")

        before = (lesson.room_id, lesson.starts_at.isoformat(), lesson.version)

    body = {**BOOKING, "kind": "transfer", "lesson_id": "l-00-1-000"}
    reply = await client.post("/bookings", json=body, headers=tokens["student1"])

    assert reply.status_code == 403

    reply = await client.post("/bookings", json=body, headers=tokens["teacher1"])

    obj = reply.json()

    async with Session() as session:
        lesson = await session.get(Lesson, body["lesson_id"])

        assert (lesson.room_id, lesson.starts_at.isoformat(), lesson.version) == before

    result = await client.patch(
        f"/bookings/{obj['id']}/status",
        json={"status": "approved"},
        headers=tokens["admin1"],
    )

    assert result.status_code == 200, result.text

    async with Session() as session:
        lesson = await session.get(Lesson, body["lesson_id"])

        assert (
            lesson.room_id == "r-017"
            and lesson.status == "moved"
            and lesson.version == before[2] + 1
        )


async def test_transfer_conflict_leaves_schedule_unchanged(client, tokens):
    body = {
        "kind": "transfer",
        "lesson_id": "l-00-1-000",
        "room_id": "r-001",
        "starts_at": "2026-09-08T05:00:00+00:00",
        "ends_at": "2026-09-08T06:30:00+00:00",
        "reason": "Тест конфликта",
    }
    reply = await client.post("/bookings", json=body, headers=tokens["teacher1"])

    obj = reply.json()
    response = await client.patch(
        f"/bookings/{obj['id']}/status",
        json={"status": "approved"},
        headers=tokens["admin1"],
    )

    assert response.status_code == 409

    async with Session() as session:
        stored = await session.get(Booking, obj["id"])

        assert stored.status == "pending"
        stored = await session.get(Lesson, body["lesson_id"])

        assert stored.room_id == "r-000"


async def test_tickets_history_access_and_room_multiplicity(client, tokens):
    body = {
        "service_id": "it",
        "room_id": "r-000",
        "text": "Рабочая станция не включается",
    }
    a, b = [
        await client.post("/tickets", json=body, headers=tokens["student1"])
        for _ in range(2)
    ]
    assert a.status_code == b.status_code == 201 and a.json()["id"] != b.json()["id"]

    path = f"/tickets/{a.json()['id']}"
    reply = await client.get(path, headers=tokens["student2"])

    assert reply.status_code == 403

    reply = await client.patch(
        path + "/status",
        json={"status": "in_progress"},
        headers=tokens["student1"],
    )

    assert reply.status_code == 403

    changed = await client.patch(
        path + "/status",
        json={"status": "in_progress"},
        headers=tokens["admin1"],
    )

    assert changed.status_code == 200, changed.text
    assert len(changed.json()["history"]) == 2

    reply = await client.patch(
        path + "/status",
        json={"status": "closed"},
        headers=tokens["admin1"],
    )

    assert reply.status_code == 409


async def test_messenger_visibility_and_read(client, tokens):
    response = await client.post(
        "/messenger/messages",
        json={"recipient_id": "student-0001", "text": "Личное сообщение"},
        headers=tokens["teacher1"],
    )

    assert response.status_code == 201, response.text

    obj = response.json()
    reply = await client.get("/messenger/messages", headers=tokens["student2"])

    messages = reply.json()["messages"]
    assert obj["id"] not in {x["id"] for x in messages}

    path = f"/messenger/messages/{obj['id']}/read"
    reply = await client.post(path, headers=tokens["student2"])

    assert reply.status_code == 403

    reply = await client.post(path, headers=tokens["student1"])

    assert reply.status_code == 200

    reply = await client.get("/messenger/messages", headers=tokens["teacher1"])

    listing = reply.json()["messages"]
    assert (
        next(x for x in listing if x["id"] == obj["id"])["read_by"][0]["user_id"]
        == "student-0001"
    )

    reply = await client.post(
        "/messenger/messages",
        json={"group_id": "g-001", "text": "Чужая группа"},
        headers=tokens["student1"],
    )

    assert reply.status_code == 403


async def test_document_access_versions_and_fragment_ids(client, tokens):
    student, admin = tokens["student1"], tokens["admin1"]
    reply = await client.get("/documents/doc-admin", headers=student)

    assert reply.status_code == 403

    reply = await client.get("/documents/doc-teacher", headers=student)

    assert reply.status_code == 403

    reply = await client.get("/documents/doc-library", headers=student)

    doc = reply.json()
    body = {
        "expected_version": 1,
        "fragments": [
            {**x, "text": x["text"] + " Обновлено."} for x in doc["fragments"]
        ],
    }
    reply = await client.put("/documents/doc-library", json=body, headers=student)

    assert reply.status_code == 403

    changed = await client.put("/documents/doc-library", json=body, headers=admin)

    assert changed.status_code == 200, changed.text
    assert changed.json()["version"] == 2
    assert [x["id"] for x in changed.json()["fragments"]] == [
        x["id"] for x in doc["fragments"]
    ]

    reply = await client.get("/documents/doc-library/versions/1", headers=student)

    old = reply.json()
    assert old["fragments"] == doc["fragments"]

    reply = await client.put("/documents/doc-library", json=body, headers=admin)

    assert reply.status_code == 409


async def test_approved_booking_cancellation_releases_room(client, tokens):
    student, admin = tokens["student1"], tokens["admin1"]
    ids = [
        (await client.post("/bookings", json=BOOKING, headers=student)).json()["id"]
        for _ in range(2)
    ]
    reply = await client.patch(
        f"/bookings/{ids[0]}/status",
        json={"status": "approved"},
        headers=admin,
    )

    assert reply.status_code == 200

    reply = await client.get("/schedule/reservations", headers=tokens["student2"])

    reservations = reply.json()
    assert len(reservations) == 1 and "owner_id" not in reservations[0]

    reply = await client.patch(
        f"/bookings/{ids[0]}/status",
        json={"status": "cancelled"},
        headers=student,
    )

    assert reply.status_code == 200

    reply = await client.patch(
        f"/bookings/{ids[1]}/status",
        json={"status": "approved"},
        headers=admin,
    )

    assert reply.status_code == 200


async def test_transfer_cancellation_restores_schedule(client, tokens):
    body = {**BOOKING, "kind": "transfer", "lesson_id": "l-00-2-000"}

    async with Session() as session:
        original = await session.get(Lesson, body["lesson_id"])

        before = (original.room_id, original.starts_at, original.ends_at)

    reply = await client.post("/bookings", json=body, headers=tokens["teacher1"])

    obj = reply.json()
    path = f"/bookings/{obj['id']}/status"
    reply = await client.patch(
        path,
        json={"status": "approved"},
        headers=tokens["admin1"],
    )

    assert reply.status_code == 200

    result = await client.patch(
        path,
        json={"status": "cancelled"},
        headers=tokens["teacher1"],
    )

    assert result.status_code == 200, result.text

    async with Session() as session:
        restored = await session.get(Lesson, body["lesson_id"])

        assert (restored.room_id, restored.starts_at, restored.ends_at) == before
        assert restored.version == 3


async def test_adjacent_intervals_and_partial_overlap(client, tokens):
    async def approve(body):
        response = await client.post("/bookings", json=body, headers=tokens["student1"])

        assert response.status_code == 201

        reply = await client.patch(
            f"/bookings/{response.json()['id']}/status",
            json={"status": "approved"},
            headers=tokens["admin1"],
        )

        return reply

    assert (await approve(BOOKING)).status_code == 200
    assert (
        await approve(
            {
                **BOOKING,
                "starts_at": "2026-09-20T08:30:00+00:00",
                "ends_at": "2026-09-20T09:30:00+00:00",
            },
        )
    ).status_code == 409
    assert (
        await approve(
            {
                **BOOKING,
                "starts_at": "2026-09-20T07:00:00+00:00",
                "ends_at": "2026-09-20T08:00:00+00:00",
            },
        )
    ).status_code == 200
    assert (
        await approve(
            {
                **BOOKING,
                "starts_at": "2026-09-20T09:00:00+00:00",
                "ends_at": "2026-09-20T10:00:00+00:00",
            },
        )
    ).status_code == 200


async def test_conflicting_transfer_cancellation_keeps_latest_state(client, tokens):
    body = {**BOOKING, "kind": "transfer", "lesson_id": "l-00-1-000"}
    reply = await client.post("/bookings", json=body, headers=tokens["teacher1"])

    obj = reply.json()
    path = f"/bookings/{obj['id']}/status"
    reply = await client.patch(
        path,
        json={"status": "approved"},
        headers=tokens["admin1"],
    )

    assert reply.status_code == 200

    reply = await client.patch(
        path,
        json={"status": "cancelled"},
        headers=tokens["teacher1"],
    )

    assert reply.status_code == 409

    async with Session() as session:
        stored = await session.get(Booking, obj["id"])

        assert stored.status == "approved"
        stored = await session.get(Lesson, body["lesson_id"])

        assert stored.room_id == BOOKING["room_id"]


@pytest.mark.parametrize(
    "path,body",
    [
        ("/messenger/messages", {"recipient_id": "", "text": "Сообщение"}),
        ("/messenger/messages", {"group_id": "", "text": "Сообщение"}),
        ("/tickets", {"service_id": "it", "room_id": "", "text": "Обращение"}),
        ("/bookings", {**BOOKING, "kind": "transfer", "lesson_id": ""}),
    ],
)
async def test_empty_reference_returns_not_found(client, tokens, path, body):
    response = await client.post(path, json=body, headers=tokens["teacher1"])

    assert response.status_code == 404


async def test_unknown_document_version_does_not_return_current(client, tokens):
    response = await client.get(
        "/documents/doc-library/fragments?version=0",
        headers=tokens["student1"],
    )

    assert response.status_code == 404


@pytest.mark.parametrize("conflict", ["teacher", "group"])
async def test_transfer_checks_teacher_and_group_separately(client, tokens, conflict):
    from datetime import datetime

    from app.modules.schedule.models import LessonGroup

    async with Session.begin() as session:
        session.add(
            Lesson(
                id="l-conflict",
                subject_id="s-0",
                week_id="w-01",
                room_id="r-016",
                teacher_id="teacher-0001" if conflict == "teacher" else "teacher-0002",
                starts_at=datetime.fromisoformat(BOOKING["starts_at"]),
                ends_at=datetime.fromisoformat(BOOKING["ends_at"]),
                kind="practice",
                status="scheduled",
                version=1,
                changes=[],
            ),
        )
        await session.flush()
        session.add(
            LessonGroup(
                lesson_id="l-conflict",
                group_id="g-001" if conflict == "teacher" else "g-000",
            ),
        )

    response = await client.post(
        "/bookings",
        json={**BOOKING, "kind": "transfer", "lesson_id": "l-00-2-000"},
        headers=tokens["teacher1"],
    )

    assert response.status_code == 201

    result = await client.patch(
        f"/bookings/{response.json()['id']}/status",
        json={"status": "approved"},
        headers=tokens["admin1"],
    )

    assert result.status_code == 409 and "schedule_conflict" in result.json()["detail"]
