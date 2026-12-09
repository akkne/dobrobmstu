"""Integration tests against FastAPI portal_service app and SQLite store."""

from __future__ import annotations

from pathlib import Path
from typing import ClassVar

from fastapi.testclient import TestClient

from portal_service.config import Settings
from portal_service.domain.errors import UnauthorizedError
from portal_service.domain.models import Caller
from portal_service.http.app import create_app


class FakeIdentityClient:
    """Deterministic SSO fake reading token string as role."""

    USERS: ClassVar[dict[str, Caller]] = {
        "student-token": Caller(
            id="11111111-1111-1111-1111-111111111111",
            email="student@example.test",
            display_name="Артём",
            role="student",
        ),
        "teacher-token": Caller(
            id="22222222-2222-2222-2222-222222222222",
            email="teacher@example.test",
            display_name="Алексей Воронов",
            role="teacher",
        ),
        "admin-token": Caller(
            id="33333333-3333-3333-3333-333333333333",
            email="admin@example.test",
            display_name="Администратор",
            role="admin",
        ),
    }

    async def authenticate(self, authorization: str | None, cookie_sso: str | None) -> Caller:
        _ = cookie_sso
        if not authorization or not authorization.startswith("Bearer "):
            raise UnauthorizedError()
        token = authorization.removeprefix("Bearer ").strip()
        caller = self.USERS.get(token)
        if caller is None:
            raise UnauthorizedError()
        return caller


def _build_client(tmp_path: Path) -> TestClient:
    schedule_path = Path(__file__).resolve().parents[4] / "schedule tables" / "bmstu-schedule.json"
    settings = Settings(
        sso_origin="http://127.0.0.1:8001",
        db_path=tmp_path / "portal.sqlite3",
        schedule_file=schedule_path if schedule_path.exists() else None,
        timezone_name="Europe/Moscow",
        bind_host="127.0.0.1",
        port=8004,
        reference_today="2026-12-09",
    )
    app = create_app(settings=settings, identity=FakeIdentityClient())
    return TestClient(app)


def test_health_and_schedule_and_assistant(tmp_path: Path) -> None:
    client = _build_client(tmp_path)
    assert client.get("/health/ready").status_code == 200

    # Unauthenticated schedule fails with 401
    unauth = client.get(
        "/api/v1/groups/ИУ5-12%2F4/schedule",
        params={"from": "2026-12-07T00:00:00+03:00", "to": "2026-12-12T00:00:00+03:00"},
    )
    assert unauth.status_code == 401

    headers = {"Authorization": "Bearer student-token"}
    sched = client.get(
        "/api/v1/groups/ИУ5-12%2F4/schedule",
        params={"from": "2026-12-07T00:00:00+03:00", "to": "2026-12-12T00:00:00+03:00"},
        headers=headers,
    )
    assert sched.status_code == 200
    items = sched.json()["items"]
    assert len(items) == 15

    # Assistant next class + draft ticket action
    q1 = client.post(
        "/api/v1/assistant/questions",
        json={"question": "Когда следующая пара?", "groupId": "ИУ5-12/4"},
        headers=headers,
    )
    assert q1.status_code == 200
    assert q1.json()["sources"][0]["kind"] == "lesson"

    q2 = client.post(
        "/api/v1/assistant/questions",
        json={"question": "Не работает проектор в 637к"},
        headers=headers,
    )
    assert q2.status_code == 200
    assert q2.json()["action"]["kind"] == "create_ticket"


def test_booking_idempotency_conflict_and_localized_errors(tmp_path: Path) -> None:
    client = _build_client(tmp_path)
    student_h = {"Authorization": "Bearer student-token"}
    teacher_h = {"Authorization": "Bearer teacher-token", "Accept-Language": "en"}
    admin_h = {"Authorization": "Bearer admin-token", "Accept-Language": "en"}

    # Student forbidden from requesting room
    forb = client.post(
        "/api/v1/requests",
        json={
            "kind": "booking",
            "roomId": "637k",
            "title": "Консультация",
            "startsAt": "2026-12-09T18:00:00+03:00",
            "endsAt": "2026-12-09T19:00:00+03:00",
        },
        headers=student_h,
    )
    assert forb.status_code == 403

    payload = {
        "kind": "booking",
        "roomId": "637k",
        "title": "Консультация по информатике",
        "startsAt": "2026-12-09T18:00:00+03:00",
        "endsAt": "2026-12-09T19:00:00+03:00",
    }
    r1 = client.post(
        "/api/v1/requests",
        json=payload,
        headers={**teacher_h, "Idempotency-Key": "idem-1"},
    )
    assert r1.status_code == 201
    req_id = r1.json()["id"]

    # Replay with same Idempotency-Key returns same id with 200
    r2 = client.post(
        "/api/v1/requests",
        json=payload,
        headers={**teacher_h, "Idempotency-Key": "idem-1"},
    )
    assert r2.status_code == 200
    assert r2.json()["id"] == req_id

    # Different payload with same Idempotency-Key -> 409
    r_conflict = client.post(
        "/api/v1/requests",
        json={**payload, "title": "Другая встреча"},
        headers={**teacher_h, "Idempotency-Key": "idem-1"},
    )
    assert r_conflict.status_code == 409

    # Admin approves request 1
    dec1 = client.post(
        f"/api/v1/requests/{req_id}/decision",
        json={"decision": "approve", "revision": 1},
        headers=admin_h,
    )
    assert dec1.status_code == 200
    assert dec1.json()["status"] == "approved"

    # Overlapping second request fails on approval with 409 room_unavailable (English message)
    r3 = client.post(
        "/api/v1/requests",
        json={**payload, "title": "Вторая встреча"},
        headers={**teacher_h, "Idempotency-Key": "idem-2"},
    )
    assert r3.status_code == 201
    req2_id = r3.json()["id"]

    dec2 = client.post(
        f"/api/v1/requests/{req2_id}/decision",
        json={"decision": "approve", "revision": 1},
        headers=admin_h,
    )
    assert dec2.status_code == 409
    body2 = dec2.json()
    assert body2["code"] == "room_unavailable"
    assert body2["fields"] == {"roomId": "unavailable"}
    assert "occupied" in body2["message"].lower()


def test_planner_and_messenger_idempotency(tmp_path: Path) -> None:
    client = _build_client(tmp_path)
    headers = {"Authorization": "Bearer student-token"}

    prop = client.post("/api/v1/planner/proposals", json={}, headers=headers)
    assert prop.status_code == 201
    prop_data = prop.json()
    assert len(prop_data["items"]) >= 1

    conf = client.post(
        f"/api/v1/planner/proposals/{prop_data['id']}/confirm",
        json={"revision": 1, "itemIds": [prop_data["items"][0]["itemId"]]},
        headers={**headers, "Idempotency-Key": "prop-1"},
    )
    assert conf.status_code == 200
    assert len(conf.json()["items"]) == 1

    # Messenger idempotent send
    m1 = client.put(
        "/api/v1/messenger/conversations/office/messages/11111111-1111-1111-1111-111111111111",
        json={"text": "Привет!"},
        headers=headers,
    )
    assert m1.status_code == 200
    m2 = client.put(
        "/api/v1/messenger/conversations/office/messages/11111111-1111-1111-1111-111111111111",
        json={"text": "Привет!"},
        headers=headers,
    )
    assert m2.status_code == 200
    assert m2.json()["message"]["id"] == m1.json()["message"]["id"]

    m_bad = client.put(
        "/api/v1/messenger/conversations/office/messages/11111111-1111-1111-1111-111111111111",
        json={"text": "Другой текст"},
        headers=headers,
    )
    assert m_bad.status_code == 409
