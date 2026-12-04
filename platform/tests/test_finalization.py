import copy
import hashlib
import json
from datetime import datetime
from pathlib import Path

import pytest

from app.testing.generator import generate, maps
from app.testing.snapshot import validate


async def test_logout_revokes_only_current_token(client, tokens):
    first = tokens["student1"]
    second = await client.post(
        "/auth/token", json={"username": "student1", "password": "volga-demo"}
    )
    second_headers = {"Authorization": "Bearer " + second.json()["access_token"]}
    reply = await client.post("/auth/logout", headers=first)
    assert reply.status_code == 204 and not reply.content

    reply = await client.get("/auth/me", headers=first)
    assert reply.status_code == 401
    reply = await client.get("/auth/me", headers=second_headers)
    assert reply.status_code == 200
    reply = await client.get("/auth/me", headers=tokens["teacher1"])
    assert reply.status_code == 200
    reply = await client.post("/auth/logout")
    assert reply.status_code == 401


@pytest.mark.parametrize("size", ["small", "demo"])
def test_generated_state_is_valid_and_consultation_is_in_finals(size):
    data = generate(42, size)
    assert validate(data) == []
    booking = data["bookings"][0]
    assert booking["starts_at"].startswith("2026-12-09")


async def test_seeded_consultation_can_be_approved_during_finals(
    client, organizer, tokens
):
    await organizer.put(
        "/clock", json={"mode": "fixed", "fixed": "2026-12-09T08:00:00+04:00"}
    )
    login = await client.post(
        "/auth/token", json={"username": "admin1", "password": "volga-demo"}
    )
    headers = {"Authorization": "Bearer " + login.json()["access_token"]}
    reply = await client.patch(
        "/bookings/b-seed-1/status", headers=headers, json={"status": "approved"}
    )
    assert reply.status_code == 200, reply.text


async def test_generated_approved_transfers_can_be_cancelled(client, organizer):
    await organizer.post("/reset", json={"size": "demo", "seed": 42})
    login = await client.post(
        "/auth/token", json={"username": "admin1", "password": "volga-demo"}
    )
    headers = {"Authorization": "Bearer " + login.json()["access_token"]}
    reply = await client.get("/bookings?limit=1000", headers=headers)
    applied = [
        row
        for row in reply.json()
        if row["kind"] == "transfer" and row["status"] == "approved"
    ]
    assert applied

    for booking in applied:
        reply = await client.patch(
            f"/bookings/{booking['id']}/status",
            headers=headers,
            json={"status": "cancelled"},
        )
        assert reply.status_code == 200, reply.text
        lessons = await client.get(
            f"/schedule/lessons?limit=1000&teacher_id={booking['owner_id']}",
            headers=headers,
        )
        lesson = next(
            (row for row in lessons.json() if row["id"] == booking["lesson_id"]), None
        )
        assert lesson is not None
        assert lesson["room_id"] == booking["original"]["room_id"]
        assert datetime.fromisoformat(lesson["starts_at"]) == datetime.fromisoformat(
            booking["original"]["starts_at"]
        )


def mutations(data):
    cases = []

    def change(label, mutate):
        broken = copy.deepcopy(data)
        mutate(broken)
        cases.append((label, broken))

    change("null date", lambda x: x["weeks"][0].update(start=None))
    change(
        "naive time", lambda x: x["lessons"][0].update(starts_at="2026-12-07T09:00:00")
    )
    change("integer ID", lambda x: x["users"][0].update(id=123))
    change("unsafe ID", lambda x: x["users"][0].update(id="../user"))
    change("duplicate ID", lambda x: x["rooms"].append(copy.deepcopy(x["rooms"][0])))
    change(
        "duplicate login",
        lambda x: x["users"][1].update(username=x["users"][0]["username"]),
    )
    change("boolean capacity", lambda x: x["rooms"][0].update(capacity=True))
    change("overflow", lambda x: x["rooms"][0].update(capacity=2**40))
    change(
        "null character",
        lambda x: x["rooms"][0].update(
            number="bad\\u0000".replace("\\u0000", "\u0000")
        ),
    )
    change("bad role", lambda x: x["users"][0].update(role="root"))
    change("wrong teacher", lambda x: x["lessons"][0].update(teacher_id="student-0001"))
    change("foreign room", lambda x: x["lessons"][0].update(room_id="missing"))
    change("dangling group", lambda x: x["lesson_groups"][0].update(group_id="missing"))
    change("missing version", lambda x: x["documents"][0].update(version=999))
    change(
        "missing document history",
        lambda x: x.update(
            document_versions=[
                version
                for version in x["document_versions"]
                if version["document_id"] != x["documents"][0]["id"]
                or version["version"] != 1
            ]
        ),
    )
    change(
        "duplicate fragment",
        lambda x: x["document_versions"][0]["fragments"].append(
            copy.deepcopy(x["document_versions"][0]["fragments"][0])
        ),
    )
    change("invalid status", lambda x: x["bookings"][0].update(status="done"))
    change("invalid version", lambda x: x["bookings"][0].update(version=2))
    change("history mismatch", lambda x: x["tickets"][0].update(version=999))
    change("secret field", lambda x: x["users"][0].update(password_hash="not-allowed"))
    change("system table", lambda x: x.update(tokens=[]))
    change("not a record", lambda x: x["receipts"].append(None))
    return cases


async def test_invalid_native_imports_are_422_and_leave_state(
    client, organizer, tokens
):
    data = generate()
    for label, broken in mutations(data):
        assert validate(broken), label
        reply = await organizer.post(
            "/snapshots/import",
            json={"id": "invalid", "version": "test", "data": broken},
        )
        assert reply.status_code == 422, (label, reply.text)
        reply = await client.get("/auth/me", headers=tokens["student1"])
        assert reply.status_code == 200, label
        reply = await client.get(
            "/schedule/rooms?limit=1000", headers=tokens["student1"]
        )
        assert len(reply.json()) == 18, label


def test_arbitrary_ids_keep_map_references_valid():
    data = generate()
    old = data["floors"][0]["id"]
    data["floors"][0]["id"] = "arbitrary-floor"
    for room in data["rooms"]:
        if room["floor_id"] == old:
            room["floor_id"] = "arbitrary-floor"
    old_room = data["rooms"][0]["id"]
    new_room = "stair-arbitrary-floor"
    for name in ("rooms", "lessons", "bookings", "tickets"):
        for row in data[name]:
            field = "id" if name == "rooms" else "room_id"
            if row.get(field) == old_room:
                row[field] = new_room
    for lesson in data["lessons"]:
        for change in lesson["changes"]:
            if change.get("room_id") == old_room:
                change["room_id"] = new_room
    assert validate(data) == []
    graph = maps(data)
    ids = [node["id"] for node in graph["nodes"]]
    assert len(ids) == len(set(ids))
    assert all(edge["from"] in ids and edge["to"] in ids for edge in graph["edges"])


def test_snapshot_rejects_unapplied_approved_transfer():
    data = generate(42, "demo")
    booking = next(
        row
        for row in data["bookings"]
        if row["kind"] == "transfer" and row["status"] == "approved"
    )
    lesson = next(row for row in data["lessons"] if row["id"] == booking["lesson_id"])
    lesson["room_id"] = "r-000" if lesson["room_id"] != "r-000" else "r-001"

    assert any("перенос не применён" in error for error in validate(data))


def test_snapshot_schema_matches_runtime_definition():
    from app.testing.snapshot import NativeSnapshot

    source = (
        Path(__file__).resolve().parents[2] / "contracts/native-snapshot.schema.json"
    )
    stored = json.loads(source.read_text())
    stored.pop("$schema")
    assert stored == NativeSnapshot.model_json_schema()


def test_contract_release_matches_artifacts_and_public_routes():
    root = Path(__file__).resolve().parents[2]
    release = json.loads((root / "contracts/release.json").read_text())
    assert release["version"] == (root / "VERSION").read_text().strip()

    for name, expected in release["sha256"].items():
        content = (root / "contracts" / name).read_bytes()
        assert hashlib.sha256(content).hexdigest() == expected

    public = json.loads((root / "contracts/openapi.json").read_text())
    assert public["info"]["version"] == release["version"]
    assert "/auth/logout" in public["paths"]
    assert not any(
        path.startswith(("/api/", "/evaluation/")) for path in public["paths"]
    )
