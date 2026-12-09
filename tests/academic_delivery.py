"""Verify writes through Gateway, Kafka delivery and owner authorization in AI Context."""

import argparse
import json
import os
import secrets
import time
from datetime import datetime, timedelta, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from uuid import uuid4


def call(base, path, *, token=None, key=None, method=None, body=None, idempotency_key=None, expected=(200,)):
    headers = {"Accept-Language": "en"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if key:
        headers["X-Context-Key"] = key
    if idempotency_key:
        headers["Idempotency-Key"] = idempotency_key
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
        except (RuntimeError, URLError) as exc:
            failure = str(exc)
        if time.monotonic() >= deadline:
            raise RuntimeError(f"{label}: {failure}")
        time.sleep(1)


def run(gateway, context):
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

    def account(suffix):
        email = f"smoke-{prefix}-{suffix}@example.test"
        password = secrets.token_hex(18)
        profile = create("/users", {"email": email, "displayName": "Smoke", "password": password}, token=None)
        return profile["id"], call(api, "/session", body={"login": email, "password": password})["accessToken"]

    student_id, student = account("student")
    _, other = account("other")
    now = datetime.now(timezone.utc)
    start = now + timedelta(hours=4)
    end = start + timedelta(hours=1)

    create("/admin/academic/groups", {"id": group, "name": group})
    create("/admin/academic/profiles", {"id": prefix, "accountId": student_id, "name": "Smoke"})
    create("/admin/academic/memberships", {"id": f"member-{prefix}", "studentProfileId": prefix,
                                          "groupId": group, "validFrom": (now.date() - timedelta(days=1)).isoformat()})
    offering = f"course-{prefix}"
    create("/admin/academic/offerings", {"id": offering, "name": "Physics", "termId": "autumn", "groupIds": [group]})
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
                          "startsAt": starts_at.isoformat(), "endsAt": ends_at.isoformat(), "revision": revision})

    save_lesson(0, start, end)
    available = urlencode({"from": now.isoformat(), "to": start.isoformat(), "equipment": "projector"})
    rooms = call(api, f"/rooms?{available}", token=admin)["items"]
    if not any(item["id"] == room for item in rooms):
        raise AssertionError("Scheduling did not find the equipped room in a free interval")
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


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("gateway")
    parser.add_argument("context", help="loopback address of AI Context in the isolated test stack")
    args = parser.parse_args()
    run(args.gateway, args.context)
