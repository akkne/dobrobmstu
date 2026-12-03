import csv
import hashlib
import json
import re
from collections import Counter, defaultdict
from datetime import datetime

from sqlalchemy import func, select

from app.infrastructure.database import Session
from app.modules.auth.models import Group, User
from app.modules.schedule.models import Lesson, Room
from app.modules.tickets.models import Ticket
from app.testing.generator import export, generate, maps
from app.testing.seed import seed


def test_generator_reproducibility_and_references():
    data = generate(42)
    assert json.dumps(data, sort_keys=True) == json.dumps(generate(42), sort_keys=True)
    assert data != generate(43)

    users = {u["id"] for u in data["users"]}
    groups = {g["id"] for g in data["groups"]}
    rooms = {r["id"] for r in data["rooms"]}

    for lesson in data["lessons"]:
        assert lesson["teacher_id"] in users
        assert lesson["room_id"] in rooms
        assert datetime.fromisoformat(lesson["ends_at"]) > datetime.fromisoformat(
            lesson["starts_at"],
        )

    assert all(x["group_id"] in groups for x in data["lesson_groups"])

    for ticket in data["tickets"]:
        assert ticket["owner_id"] in users
        assert ticket["history"][0]["actor"] == ticket["owner_id"]
        assert ticket["history"][-1]["status"] == ticket["status"]
        assert len(ticket["history"]) == ticket["version"]

    sizes = Counter(u["group_id"] for u in data["users"] if u["role"] == "student")
    groups_by_lesson = defaultdict(list)

    for link in data["lesson_groups"]:
        groups_by_lesson[link["lesson_id"]].append(link["group_id"])

    capacity = {room["id"]: room["capacity"] for room in data["rooms"]}

    for lesson in data["lessons"]:
        assert capacity[lesson["room_id"]] >= sum(
            sizes[g] for g in groups_by_lesson[lesson["id"]]
        )

    graph = maps(data)
    nodes = {n["id"] for n in graph["nodes"]}
    assert rooms <= nodes
    assert all(e["from"] in nodes and e["to"] in nodes for e in graph["edges"])
    assert all(e["weight"] > 0 for e in graph["edges"])


async def test_seed_repeat_does_not_duplicate(database):
    async with Session.begin() as session:
        query = select(func.count()).select_from(User)

        before = await session.scalar(query)

        await seed(session)
        query = select(func.count()).select_from(User)

        stored_count = await session.scalar(query)

        assert stored_count == before == 49


async def test_auth_and_schedule(client, tokens):
    reply = await client.get("/health")

    assert reply.status_code == 200

    reply = await client.get("/auth/me")

    assert reply.status_code == 401

    reply = await client.post(
        "/auth/token",
        json={"username": "admin1", "password": "bad"},
    )

    assert reply.status_code == 401

    student = tokens["student1"]
    reply = await client.get("/auth/me", headers=student)

    assert reply.json()["role"] == "student"

    reply = await client.get("/schedule/students", headers=student)

    assert len(reply.json()) == 1

    reply = await client.get("/schedule/students", headers=tokens["admin1"])

    assert len(reply.json()) == 40

    reply = await client.get("/schedule/lessons", headers=student)

    lessons = reply.json()
    assert lessons and all(x["group_ids"] for x in lessons)

    reply = await client.get(
        "/schedule/lessons?from_date=2026-09-01T00:00:00",
        headers=student,
    )

    assert reply.status_code == 422

    reply = await client.get("/openapi.json")

    schema = reply.json()
    assert "/schedule/rooms" in schema["paths"]


def test_export_checksums_training_and_graph_connectivity(tmp_path):
    data = generate(54)
    export(data, tmp_path)
    original = (tmp_path / "SHA256SUMS").read_bytes()
    export(generate(54), tmp_path)
    assert original == (tmp_path / "SHA256SUMS").read_bytes()

    for line in original.decode().splitlines():
        digest, name = line.split("  ")
        assert hashlib.sha256((tmp_path / name).read_bytes()).hexdigest() == digest

    rows = list(csv.DictReader((tmp_path / "datasets/requests_train.csv").open()))
    assert (
        len(rows)
        == len({x["id"] for x in rows})
        == len({x["text"] for x in rows})
        == 3000
    )

    counts = Counter(x["service_id"] for x in rows)
    assert set(counts) == {s["id"] for s in data["services"]}
    assert len(set(counts.values())) > 1
    assert (
        len(json.loads((tmp_path / "datasets/questions_open.json").read_text())) == 40
    )

    graph = maps(data)
    neighbors = defaultdict(set)

    for edge in graph["edges"]:
        neighbors[edge["from"]].add(edge["to"])
        neighbors[edge["to"]].add(edge["from"])

    found = {graph["nodes"][0]["id"]}
    queue = list(found)

    while queue:
        for neighbor in neighbors[queue.pop()]:
            if neighbor not in found:
                found.add(neighbor)
                queue.append(neighbor)

    assert len(found) == len(graph["nodes"])

    for floor in data["floors"]:
        svg = (tmp_path / "maps" / f"{floor['id']}.svg").read_text()

        for room in data["rooms"]:
            if room["floor_id"] == floor["id"]:
                assert f'id="{room["id"]}"' in svg


async def test_demo_database_volume_and_references(organizer):
    result = await organizer.post("/reset", json={"size": "demo", "seed": 7})

    assert result.status_code == 200, result.text

    async with Session.begin() as session:
        query = select(func.count()).select_from(User).where(User.role == "student")

        stored_count = await session.scalar(query)

        assert stored_count == 2000

        query = select(func.count()).select_from(User).where(User.role == "teacher")

        stored_count = await session.scalar(query)

        assert stored_count == 150

        query = select(func.count()).select_from(Group)

        stored_count = await session.scalar(query)

        assert stored_count == 80

        query = select(func.count()).select_from(Room)

        stored_count = await session.scalar(query)

        assert stored_count == 300

        query = select(func.count()).select_from(Lesson)

        stored_count = await session.scalar(query)

        assert stored_count >= 7200


async def test_snapshot_import_validation_and_reset(client, organizer, tokens):
    snapshot = generate(
        seed=99,
        size="small",
        students=5,
        teachers=2,
        groups=1,
        rooms=3,
        weeks=1,
    )
    snapshot["lessons"][0]["room_id"] = snapshot["rooms"][-1]["id"]
    booking = snapshot["bookings"][0]
    snapshot["bookings"].append(
        {**booking, "id": "b-seed-conflict", "owner_id": "teacher-0002"},
    )
    document = snapshot["documents"][0]
    document["version"] = 2
    version = next(
        v for v in snapshot["document_versions"] if v["document_id"] == document["id"]
    )
    snapshot["document_versions"].append(
        {**version, "version": 2, "fragments": [{"id": "new-p-1", "text": "Новое"}]},
    )

    broken = json.loads(json.dumps(snapshot))
    broken["lessons"][0]["room_id"] = "r-missing"

    marker = await client.post(
        "/tickets",
        json={"service_id": "it", "text": "Перед импортом снапшота"},
        headers=tokens["student1"],
    )

    assert marker.status_code == 201

    reply = await organizer.post(
        "/snapshots/import",
        json={"id": "test-snapshot", "version": "1.0.0", "data": broken},
    )

    assert reply.status_code == 422

    async with Session() as session:
        query = select(func.count()).select_from(Ticket)

        assert await session.scalar(query) == 11

    reply = await organizer.post(
        "/snapshots/import",
        json={"id": "test-snapshot", "version": "1.0.0", "data": snapshot},
    )

    assert reply.status_code == 200, reply.text
    assert reply.json()["snapshot_id"] == "test-snapshot"

    login = await client.post(
        "/auth/token",
        json={"username": "admin1", "password": "volga-demo"},
    )
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    reply = await client.get("/schedule/lessons", headers=headers)

    lessons = {x["id"]: x for x in reply.json()}
    assert (
        lessons[snapshot["lessons"][0]["id"]]["room_id"] == snapshot["rooms"][-1]["id"]
    )

    reply = await client.get(f"/documents/{document['id']}", headers=headers)

    assert reply.json()["version"] == 2

    reply = await client.get("/tickets", headers=headers)

    assert reply.status_code == 200
    assert len(reply.json()) == 10
    assert all(x["text"] != "Перед импортом снапшота" for x in reply.json())

    reply = await organizer.post("/reset", json={"size": "small", "seed": 42})

    assert reply.status_code == 200, reply.text

    async with Session() as session:
        query = select(func.count()).select_from(Ticket)

        assert await session.scalar(query) == 10


async def test_offline_reference_openapi_and_all_lists(client, tokens):
    docs = await client.get("/docs")

    assert docs.status_code == 200 and "SwaggerUIBundle" in docs.text

    for url in re.findall(r'(?:src|href)=["\']([^"\']+)["\']', docs.text):
        if url.startswith("data:"):
            continue

        assert url.startswith("/docs-assets/")

        response = await client.get(url)

        assert response.status_code == 200 and response.content

    for path in (
        "groups",
        "students",
        "teachers",
        "subjects",
        "buildings",
        "floors",
        "rooms",
        "weeks",
        "lessons",
        "maps",
        "reservations",
        "lesson-types",
    ):
        response = await client.get(f"/schedule/{path}", headers=tokens["student1"])

        assert response.status_code == 200, response.text

    reply = await client.get("/openapi.json")

    schema = reply.json()
    assert schema["components"]["schemas"]["RoomOut"]["properties"]["geometry"]

    headers = schema["paths"]["/messenger/messages"]["post"]["parameters"]
    assert any(h["name"] == "Idempotency-Key" and h["in"] == "header" for h in headers)


def test_export_volume_change_removes_previous_generated_floor_plans(tmp_path):
    export(generate(), tmp_path)
    tiny = generate(students=1, teachers=1, groups=1, rooms=1, weeks=1)
    export(tiny, tmp_path)
    assert len(list((tmp_path / "maps").glob("*.svg"))) == 3

    fresh = tmp_path / "fresh"
    export(tiny, fresh)
    assert (tmp_path / "SHA256SUMS").read_bytes() == (fresh / "SHA256SUMS").read_bytes()


async def test_portal_pages_served(client):
    reply = await client.get("/portal/")

    assert reply.status_code == 200

    reply = await client.get("/portal/login.html")

    assert reply.status_code == 200


async def test_openapi_contracts_unchanged(client, organizer):
    from pathlib import Path

    contracts = Path(__file__).resolve().parents[2] / "contracts"
    reply = await client.get("/openapi.json")

    assert reply.json() == json.loads((contracts / "openapi.json").read_text())

    reply = await organizer.get("/openapi.json")

    assert reply.json() == json.loads(
        (contracts / "organizer.openapi.json").read_text(),
    )


def test_schedule_has_no_unplanned_conflicts():
    data = generate(42)
    assert len({g["name"] for g in data["groups"]}) == len(data["groups"])
    assert len(data["subjects"]) > 6

    primary = data["lessons"][:60]
    assert primary[0]["status"] == "cancelled" and primary[1]["status"] == "moved"
    assert primary[2]["changes"] and primary[2]["room_id"] == primary[3]["room_id"]

    groups = defaultdict(set)

    for link in data["lesson_groups"]:
        groups[link["lesson_id"]].add(link["group_id"])

    assert len(groups[primary[4]["id"]]) == 2

    by_day = defaultdict(list)

    for lesson in data["lessons"]:
        if lesson["status"] != "cancelled":
            by_day[lesson["starts_at"][:10]].append(lesson)

    expected = {
        frozenset((primary[2]["id"], primary[3]["id"])),
        frozenset((primary[4]["id"], primary[5]["id"])),
    }
    found = set()

    for lessons in by_day.values():
        for i, a in enumerate(lessons):
            for b in lessons[i + 1 :]:
                if a["starts_at"] < b["ends_at"] and b["starts_at"] < a["ends_at"]:
                    if (
                        a["room_id"] == b["room_id"]
                        or a["teacher_id"] == b["teacher_id"]
                        or groups[a["id"]] & groups[b["id"]]
                    ):
                        found.add(frozenset((a["id"], b["id"])))

    assert found == expected
    assert len(data["lessons"]) > 2 * len(primary)
