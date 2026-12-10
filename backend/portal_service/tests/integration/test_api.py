"""Integration tests against FastAPI portal_service app and SQLite store."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime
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
            display_name="Тестовый студент",
            role="student",
        ),
        "lead-token": Caller(
            id="44444444-4444-4444-4444-444444444444",
            email="lead@example.test",
            display_name="Староста",
            role="lead",
            lead_group_id="ИУ5-12/4",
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


class FixedClock:
    def now(self) -> datetime:
        return datetime.fromisoformat("2026-12-09T14:00:00+03:00")


def _build_client(tmp_path: Path, *, with_export: bool = True) -> TestClient:
    schedule_path = tmp_path / "schedule.json"
    if with_export:
        schedule_path.write_text(
            json.dumps(
                {
                    "groups": [
                        {
                            "name": "ИУ5-12/4",
                            "events": [
                                {
                                    "id": "exported-lesson",
                                    "title": "Учебное занятие",
                                    "start": "2026-12-09T10:00:00+03:00",
                                    "end": "2026-12-09T11:00:00+03:00",
                                    "location": "637к",
                                    "teachers": ["Преподаватель из выгрузки"],
                                }
                            ],
                        }
                    ],
                    "rooms": [
                        {
                            "id": "637k",
                            "label": "637к",
                            "building_ru": "Корпус",
                            "building_en": "Building",
                            "capacity": 40,
                            "equipment": ["projector"],
                            "accessible": True,
                        }
                    ],
                }
            ),
            encoding="utf-8",
        )
    settings = Settings(
        sso_origin="http://127.0.0.1:8001",
        db_path=tmp_path / "portal.sqlite3",
        schedule_file=schedule_path,
        timezone_name="Europe/Moscow",
        bind_host="127.0.0.1",
        port=8004,
    )
    return TestClient(
        create_app(settings=settings, identity=FakeIdentityClient(), clock=FixedClock())
    )


def test_catalog_uses_configured_export_for_existing_group(tmp_path: Path) -> None:
    client = _build_client(tmp_path)
    assert client.get("/health/ready").status_code == 200
    path = "/api/v1/groups/ИУ5-12%2F4/schedule"
    params = {"from": "2026-12-07T00:00:00+03:00", "to": "2026-12-12T00:00:00+03:00"}
    assert client.get(path, params=params).status_code == 401
    headers = {"Authorization": "Bearer student-token"}
    response = client.get(path, params=params, headers=headers)
    assert response.status_code == 200
    assert [item["id"] for item in response.json()["items"]] == ["exported-lesson"]


def test_unconfigured_catalog_and_new_workspace_are_empty(tmp_path: Path) -> None:
    client = _build_client(tmp_path, with_export=False)
    headers = {"Authorization": "Bearer student-token"}
    for path in (
        "/groups",
        "/news",
        "/planner/tasks",
        "/notes",
        "/messenger/conversations",
        "/teams",
    ):
        response = client.get(f"/api/v1{path}", headers=headers)
        assert response.status_code == 200
        assert response.json()["items"] == []
    assert client.get("/api/v1/academic/me", headers=headers).json()["selectedGroupId"] is None
    assert client.get("/api/v1/retakes", headers=headers).json() == {"slots": []}
    assert (
        client.post(
            "/api/v1/assistant/questions", json={"question": "Next class?"}, headers=headers
        ).status_code
        == 404
    )


def _insert_existing_conversation(tmp_path: Path) -> str:
    with sqlite3.connect(tmp_path / "portal.sqlite3") as connection:
        connection.execute(
            """INSERT INTO conversations (id, user_id, title_ru, title_en, initials_ru, initials_en,
                    unread, last_preview_ru, last_preview_en, last_time_ru, last_time_en)
                    VALUES (?, ?, ?, ?, ?, ?, 0, '', '', '', '')""",
            (
                "existing-conversation",
                FakeIdentityClient.USERS["student-token"].id,
                "Диалог",
                "Conversation",
                "Д",
                "C",
            ),
        )
    return "existing-conversation"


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

    create = client.post(
        "/api/v1/planner/tasks",
        json={"title": "Проверка плана", "dueDate": "2026-12-10"},
        headers=headers,
    )
    assert create.status_code == 201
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
    thread = _insert_existing_conversation(tmp_path)
    send_path = (
        f"/api/v1/messenger/conversations/{thread}/messages/11111111-1111-1111-1111-111111111111"
    )
    m1 = client.put(
        send_path,
        json={"text": "Привет!"},
        headers=headers,
    )
    assert m1.status_code == 200
    m2 = client.put(
        send_path,
        json={"text": "Привет!"},
        headers=headers,
    )
    assert m2.status_code == 200
    assert m2.json()["message"]["id"] == m1.json()["message"]["id"]

    m_bad = client.put(
        send_path,
        json={"text": "Другой текст"},
        headers=headers,
    )
    assert m_bad.status_code == 409


def test_attachment_is_private_and_idempotent(tmp_path: Path) -> None:
    client = _build_client(tmp_path)
    student = {"Authorization": "Bearer student-token"}
    teacher = {"Authorization": "Bearer teacher-token"}
    prefix = "/api/v1/messenger/conversations"
    thread = _insert_existing_conversation(tmp_path)
    path = f"{prefix}/{thread}/messages"
    body = {"attachmentName": "schedule.txt", "attachmentBase64": "aGVsbG8="}
    original = client.put(f"{path}/file-test", json=body, headers=student)
    assert original.status_code == 200
    message_id = original.json()["message"]["id"]
    assert client.put(f"{path}/file-test", json=body, headers=student).json() == original.json()
    changed = {**body, "attachmentBase64": "d29ybGQ="}
    assert client.put(f"{path}/file-test", json=changed, headers=student).status_code == 409
    assert client.get(f"{path}/{message_id}/attachment", headers=student).json() == {
        "name": "schedule.txt",
        "base64": "aGVsbG8=",
    }
    assert client.get(f"{path}/{message_id}/attachment", headers=teacher).status_code == 404
    assert (
        client.put(
            f"{path}/bad-name", json={**body, "attachmentName": "../other.txt"}, headers=student
        ).status_code
        == 400
    )


def test_archived_conversations_do_not_recreate_client_supplied_peers(tmp_path: Path) -> None:
    client = _build_client(tmp_path)
    headers = {"Authorization": "Bearer student-token"}
    response = client.post(
        "/api/v1/messenger/conversations/direct",
        json={"peerId": "client-supplied-id", "fullName": "Данные запроса"},
        headers=headers,
    )
    assert response.status_code == 404
    assert client.get("/api/v1/messenger/conversations", headers=headers).json()["items"] == []


def test_group_events_are_server_persisted_and_only_representative_can_publish(
    tmp_path: Path,
) -> None:
    client = _build_client(tmp_path)
    route = "/api/v1/group-events"
    group = "ИУ5-12/4"
    student = {"Authorization": "Bearer student-token"}
    lead = {"Authorization": "Bearer lead-token"}
    body = {
        "groupId": group,
        "title": "Собрание группы",
        "day": "2026-12-10",
        "start": "13:00",
        "end": "13:30",
    }
    assert client.post(route, json=body, headers=student).status_code == 403
    created = client.post(route, json=body, headers=lead)
    assert created.status_code == 201
    assert created.json()["kind"] == "groupEvent"
    assert client.get(route, params={"groupId": group}, headers=student).json()["items"] == [
        created.json()
    ]
    path = f"{route}/{created.json()['id']}"
    assert client.delete(path, headers=student).status_code == 404
    assert client.delete(path, headers=lead).status_code == 204
    assert client.get(route, params={"groupId": group}, headers=lead).json()["items"] == []


def test_calendar_group_preference_is_scoped_to_the_session(tmp_path: Path) -> None:
    client = _build_client(tmp_path)
    path = "/api/v1/academic/me/group"
    student = {"Authorization": "Bearer student-token"}
    lead = {"Authorization": "Bearer lead-token"}
    assert client.get(path).status_code == 401
    assert client.put(path, headers=student, json={"groupId": "ИУ5-12/4"}).status_code == 200
    assert client.put(path, headers=student, json={"groupId": "unknown"}).status_code == 404
    assert client.get(path, headers=student).json() == {"selectedGroupId": "ИУ5-12/4"}
    assert client.get(path, headers=lead).json() == {"selectedGroupId": None}
