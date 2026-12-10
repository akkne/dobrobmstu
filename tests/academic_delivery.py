"""Verify writes through Gateway, Kafka delivery and owner authorization in AI Context."""

import argparse
import json
import os
import secrets
import subprocess
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from uuid import uuid4
from zoneinfo import ZoneInfo


def call(base, path, *, token=None, key=None, method=None, body=None, idempotency_key=None, revision=None, expected=(200,)):
    headers = {"Accept-Language": "en"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if key:
        headers["X-Context-Key"] = key
    if idempotency_key:
        headers["Idempotency-Key"] = idempotency_key
    if revision is not None:
        headers["If-Match"] = str(revision)
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    request = Request(base.rstrip("/") + path, data=data, headers=headers, method=method)
    try:
        response = urlopen(request, timeout=10)
    except HTTPError as exc:
        response = exc
    with response:
        payload = response.read()
        if response.status not in expected:
            raise RuntimeError(f"{request.get_method()} {path}: "
                               f"HTTP {response.status}, {payload[:300].decode(errors='replace')}")
        return json.loads(payload) if payload else None


def until(verify, label, timeout=90):
    deadline = time.monotonic() + timeout
    while True:
        try:
            if verify():
                return
            failure = "condition still false"
        except (RuntimeError, OSError) as exc:
            failure = str(exc)
        if time.monotonic() >= deadline:
            raise RuntimeError(f"{label}: {failure}")
        time.sleep(1)


def run(gateway, context, assistant=False):
    if assistant and (
        os.environ.get("AI002_DISPOSABLE_STACK") != "1"
        or os.environ.get("COMPOSE_PROJECT_NAME") != "ai002-ci"
    ):
        raise RuntimeError("--assistant runs destructive search tests only in the ai002-ci disposable project")
    prefix = uuid4().hex[:12]
    key = os.environ["CONTEXT_SERVICE_KEY"]
    api = gateway.rstrip("/") + "/api/v1"
    email = os.environ["SSO_ADMIN_EMAIL"]
    password = os.environ["SSO_ADMIN_PASSWORD"]
    until(lambda: call(gateway, "/health/ready"), "SSO readiness")
    admin = call(api, "/session", body={"login": email, "password": password})["accessToken"]
    for path in ["/academic/me", "/planner/tasks"]:
        until(lambda: call(api, path, token=admin), path)
    until(lambda: call(api, "/rooms", expected=(401,)), "Scheduling readiness")
    until(lambda: call(context, "/health/ready"), "AI Context readiness")
    group = f"group-{prefix}"
    lesson = f"lesson-{prefix}"
    room = f"room-{prefix}"

    def create(suffix, payload, token=admin):
        return call(api, suffix, token=token, body=payload, expected=(200, 201))

    def account(suffix, role=None):
        email = f"smoke-{prefix}-{suffix}@example.test"
        password = secrets.token_hex(18)
        data = {"email": email, "displayName": "Smoke", "password": password}
        if role:
            profile = create("/admin/users", {**data, "role": role})
        else:
            profile = create("/users", data, token=None)
        return profile["id"], call(api, "/session", body={"login": email, "password": password})["accessToken"]

    student_id, student = account("student")
    _, other = account("other")
    teacher_account, teacher_session = account("teacher", "teacher")
    teacher = f"teacher-{prefix}"
    create("/admin/academic/teachers", {
        "id": teacher, "accountId": teacher_account, "name": "Verified Test Teacher",
    })
    now = datetime.now(timezone.utc)
    start = now + timedelta(hours=4)
    end = start + timedelta(hours=1)

    create("/admin/academic/groups", {"id": group, "name": group})
    create("/admin/academic/profiles", {"id": prefix, "accountId": student_id, "name": "Smoke"})
    create("/admin/academic/memberships", {"id": f"member-{prefix}", "studentProfileId": prefix,
                                          "groupId": group, "validFrom": (now.date() - timedelta(days=1)).isoformat()})
    offering = f"course-{prefix}"
    create("/admin/academic/offerings", {"id": offering, "name": "Physics", "termId": "autumn", "groupIds": [group]})
    create("/admin/academic/teaching-assignments", {
        "teacherId": teacher, "offeringId": offering, "validFrom": (now.date() - timedelta(days=1)).isoformat(),
    })
    assignment = create("/planner/assignments", {
        "title": "Course deadline", "kind": "academic", "audience": {"kind": "offering", "id": offering},
    })
    assignment_id = assignment["id"]
    call(api, f"/planner/assignments/{assignment_id}", token=student)
    call(api, f"/planner/assignments/{assignment_id}", token=other, expected=(404,))
    create("/admin/academic/rooms", {"id": room, "number": prefix, "building": "A", "capacity": 24, "equipment": ["projector"]})
    def save_lesson(revision, starts_at, ends_at):
        return call(api, f"/admin/scheduling/lessons/{lesson}", token=admin, method="PUT",
                    idempotency_key=f"{prefix}-{revision}", expected=(200, 201),
                    body={"title": "Kafka smoke", "roomId": room, "groupIds": [group], "subgroupIds": [],
                          "startsAt": starts_at.isoformat(), "endsAt": ends_at.isoformat(),
                          "teacherAccountId": teacher_account, "offeringId": offering, "revision": revision})

    save_lesson(0, start, end)
    verify_gradebook(api, admin, teacher_session, student, other, lesson, prefix, offering, start)
    available = urlencode({"from": now.isoformat(), "to": start.isoformat(), "equipment": "projector"})
    rooms = call(api, f"/rooms?{available}", token=admin)["items"]
    if not any(item["id"] == room for item in rooms):
        raise AssertionError("Scheduling did not find the equipped room in a free interval")
    reservation_path = "/classroom-reservations"
    slot_start = now + timedelta(hours=2)
    slot_end = now + timedelta(hours=3)
    slot_query = urlencode({"from": slot_start.isoformat(), "to": slot_end.isoformat()})
    rooms = call(api, f"{reservation_path}/availability?{slot_query}", token=admin)["items"]
    if not any(item["id"] == room for item in rooms):
        raise AssertionError("Reservation did not find the room in a free interval")
    booking = {"roomId": room, "startsAt": slot_start.isoformat(), "endsAt": slot_end.isoformat()}
    call(api, reservation_path, token=student, body=booking, idempotency_key=f"{prefix}-student", expected=(403,))
    confirmation = call(api, reservation_path, token=admin, body=booking, idempotency_key=f"{prefix}-book", expected=(201,))
    replay = call(api, reservation_path, token=admin, body=booking, idempotency_key=f"{prefix}-book", expected=(201,))
    if confirmation["status"] != "approved" or confirmation["id"] != replay["id"]:
        raise AssertionError("Reservation confirmation and replay do not agree")
    conflict = call(api, reservation_path, token=admin, body=booking, idempotency_key=f"{prefix}-conflict", expected=(409,))
    if conflict["code"] != "room_unavailable":
        raise AssertionError("Overlapping reservation did not report occupancy")
    calendar = urlencode({"from": slot_start.isoformat(), "to": end.isoformat()})
    occupancy = call(api, f"{reservation_path}/rooms/{room}/schedule?{calendar}", token=admin)["items"]
    if [interval["kind"] for interval in occupancy] != ["reservation", "lesson"]:
        raise AssertionError("Room schedule did not include both the reservation and the lesson")
    task = create("/planner/tasks", {"title": "Private smoke task"}, student)
    task_id = task["id"]

    def changes(session):
        return call(context, "/internal/v1/context/query", key=key, token=session, body={
            "intent": "changes", "from": (now - timedelta(minutes=5)).isoformat(),
            "to": (now + timedelta(minutes=10)).isoformat(),
        })

    def references(session):
        return {source["id"]: source["version"] for source in changes(session)["sources"]}

    until(lambda: {room, lesson, task_id, assignment_id} <= references(student).keys(), "three owner events in AI Context")
    save_lesson(1, start + timedelta(hours=1), end + timedelta(hours=1))
    until(lambda: references(student).get(lesson) == 2, "rescheduled lesson version in AI Context")
    outsiders_view = references(other)
    if {task_id, lesson, assignment_id} & outsiders_view.keys():
        raise AssertionError("Another student received restricted academic data")
    print("PASS All three Kafka streams, equipped room search, course audience, reschedule and student isolation.")
    if assistant:
        verify_assistant(gateway, api, context, key, student, other, group, lesson, teacher, start + timedelta(hours=1))


def verify_gradebook(api, admin, teacher, student, other, lesson, student_profile, offering, start):
    query = urlencode({"from": start.isoformat(), "to": (start + timedelta(hours=2)).isoformat()})
    page = call(api, f"/admin/scheduling/lessons?{query}", token=admin)["items"]
    scheduled = next(item for item in page if item["id"] == lesson)
    assert scheduled["offeringId"] == offering
    book = f"/academic/gradebook/lessons/{lesson}"
    grades = f"/academic/me/grades?{urlencode({'offeringId': offering})}"
    roster = call(api, book, token=teacher)["students"]
    assert [row["studentProfileId"] for row in roster] == [student_profile]
    call(api, book, token=student, expected=(403,))
    lab = f"{book}/students/{student_profile}/assessments/lab"
    payload = {"lessonRevision": scheduled["revision"], "revision": 0, "points": 0, "maxPoints": 10}
    grade = call(api, lab, token=teacher, method="PUT", body=payload)
    assert grade["assessmentKind"] == "lab" and grade["value"] == "0"
    call(api, lab, token=teacher, method="PUT", body=payload, expected=(409,))
    changed = call(api, lab, token=teacher, method="PUT", body={**payload, "revision": grade["revision"], "points": 7.5})
    personal = call(api, grades, token=student)["items"]
    assert [(row["gradeId"], row["subject"], row["value"]) for row in personal] == [(changed["gradeId"], "Physics", "7.5")]
    assert call(api, grades, token=other)["items"] == []
    target = f"{book}/grades/{changed['gradeId']}?lessonRevision={scheduled['revision']}"
    call(api, target, token=teacher, method="DELETE", revision=changed["revision"], expected=(403,))
    call(api, target, token=admin, method="DELETE", revision=changed["revision"], expected=(204,))
    assert call(api, grades, token=student)["items"] == []
    print("PASS Lesson gradebook through Gateway, Scheduling, Academic Directory and SSO.")


def verify_assistant(gateway, api, context, key, student, other, group, lesson, teacher, start):
    def ask(question, token=student, group_id=None, expected=(200,)):
        body = {"question": question}
        if group_id is not None:
            body["groupId"] = group_id
        return call(api, "/assistant/questions", token=token, body=body, expected=expected)

    def context_query(payload, token=student, expected=(200,)):
        return call(context, "/internal/v1/context/query", key=key, token=token, body=payload, expected=expected)

    until(lambda: call(gateway, "/health/assistant/ready"), "AI call reachable and ready")
    reply = ask("Who teaches my next class?", group_id=group)
    assert [(s["kind"], s["id"]) for s in reply["sources"]] == [("lesson", lesson), ("teacher", teacher)]
    assert "Verified Test Teacher" in reply["text"]
    moscow = ZoneInfo("Europe/Moscow")
    day = start.astimezone(moscow).date().isoformat()
    bounds = urlencode({
        "from": f"{day}T00:00:00+03:00",
        "to": f"{(start.astimezone(moscow).date() + timedelta(days=1)).isoformat()}T00:00:00+03:00",
    })
    stored = call(api, f"/groups/{group}/schedule?{bounds}", token=student)["items"]
    schedule = ask(f"Schedule on {day}", group_id=group)
    assert [s["id"] for s in schedule["sources"]] == [item["id"] for item in stored] == [lesson]
    assert ask("When is my next class?", other, group, (404,))["code"] == "not_found"
    assert ask("What about it?")["sources"] == []
    assert ask("A" * 501, expected=(400,))["code"] == "question_too_long"
    assert ask("When is my next class?")["sources"] == []

    def library_matches():
        isbn = ask("ISBN: 978-5-7038-6184-4")
        return len(isbn["sources"]) == 1 and isbn["sources"][0]["href"] == "https://library.bmstu.ru/Catalog/Details/575692"

    until(library_matches, "library ISBN via Elasticsearch and the gateway")
    for query in ("Рудаков", "Программирование на языке C++", "линейная алгебра"):
        assert ask(f"Library: {query}")["sources"], query
    assert ask("Library: 9780000000000")["sources"] == []
    assert ask("Library: Рудаков", other, group)["sources"]
    until(lambda: any(x["id"] == lesson for x in context_query({"intent": "search", "query": lesson})["sources"]),
          "owner-verified academic search by ID")

    def compose(*args):
        subprocess.run(["docker", "compose", "--project-directory", ".", *args], check=True, timeout=90)

    # Fault injection is only used in the isolated stack started by the workflow.
    compose("stop", "context-search")
    try:
        assert ask("Library: Рудаков", expected=(503,))["code"] == "library_unavailable"
        assert ask("When is my next class?", group_id=group)["sources"][0]["id"] == lesson
    finally:
        compose("start", "context-search")
    until(library_matches, "library search after Elasticsearch restart")

    # Rebuild both derivatives from PostgreSQL after removing only disposable CI indices.
    compose("stop", "ai-context")
    try:
        compose("exec", "-T", "context-search", "curl", "-fsS", "-XDELETE",
                "http://localhost:9200/ai-context-v1,ai-library-v1")
        compose("run", "--rm", "--no-deps", "-T", "ai-context", "reindex")
    finally:
        compose("start", "ai-context")
    until(library_matches, "library search rebuilt from PostgreSQL")
    until(lambda: context_query({"intent": "search", "query": lesson})["facts"], "rebuilt academic search")

    # The canonical withdrawal must be visible immediately, regardless of refresh lag.
    replacement = json.loads(Path("backend/ai_context/catalog/bmstu-demo.json").read_text(encoding="utf-8"))[0]
    replacement.update(version=2, withdrawn=True)
    subprocess.run(["docker", "compose", "--project-directory", ".", "exec", "-T", "ai-context", "sh", "-c",
                    "cat > /tmp/withdraw.json && dotnet AiContext.dll import-library /tmp/withdraw.json"],
                   input=json.dumps([replacement]), text=True, check=True, timeout=30)
    assert ask("ISBN: 978-5-7038-6184-4")["sources"] == []
    assert ask("Library: линейная алгебра")["sources"]

    call(api, "/session", token=student, method="DELETE", expected=(204,))
    assert ask("Library: Рудаков", expected=(401,))["code"] == "unauthorized"
    assert context_query({"intent": "librarySearch", "query": "Рудаков"}, expected=(401,))["code"] == "unauthorized"
    print("PASS Gateway to AI Call to AI Context, live SSO and owners, schedule, true Elasticsearch, outage and revoked sessions.")



if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("gateway")
    parser.add_argument("context", help="loopback address of AI Context in the isolated test stack")
    parser.add_argument("--assistant", action="store_true", help="run assistant and search outage checks on an isolated stack")
    args = parser.parse_args()
    run(args.gateway, args.context, args.assistant)
