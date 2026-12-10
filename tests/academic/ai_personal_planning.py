"""Exercise AI Call and Personal Planner against the disposable academic stack."""

import os
import secrets
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time, timedelta, timezone
from urllib.parse import urlencode
from uuid import uuid4

from academic_delivery import call, until


def run():
    gateway = "http://localhost:8000"
    api = gateway + "/api/v1"
    assistant = "/assistant/planner"
    until(lambda: call(gateway, "/health/assistant/ready"), "assistant ready")

    def account():
        login = f"plan-{uuid4().hex}@example.test"
        password = secrets.token_hex(18)
        profile = call(api, "/users", body={"email": login, "password": password, "displayName": "Planning Smoke"}, expected=(200, 201))
        return profile["id"], call(api, "/session", body={"login": login, "password": password})["accessToken"]

    student, original = account()
    _, other = account()

    def ask(path, body, token=original, headers=None, expected=(200,)):
        return call(api, assistant + path, body=body, token=token, idempotency_key=headers, expected=expected)

    now = datetime.now(timezone.utc)
    tomorrow = now.date() + timedelta(days=1)
    start = datetime.combine(tomorrow, time.min, timezone.utc)
    end = start + timedelta(days=4)
    qs = urlencode({"from": start.isoformat(), "to": end.isoformat()})
    admin = call(api, "/session", body={
        "login": os.environ["SSO_ADMIN_EMAIL"], "password": os.environ["SSO_ADMIN_PASSWORD"],
    })["accessToken"]
    prefix = f"plan-{uuid4().hex[:10]}"
    for path, data in [
        ("/admin/academic/groups", {"id": prefix, "name": prefix}),
        ("/admin/academic/profiles", {"id": prefix, "accountId": student, "name": "Planning Smoke"}),
        ("/admin/academic/memberships", {"id": prefix, "studentProfileId": prefix,
                                        "groupId": prefix, "validFrom": (now.date() - timedelta(days=1)).isoformat()}),
    ]:
        call(api, path, token=admin, body=data, expected=(200, 201))
    call(api, f"/admin/scheduling/lessons/{prefix}", method="PUT", token=admin, expected=(200, 201),
         idempotency_key=prefix, body={
            "revision": 0, "title": "CI scheduled lesson", "groupIds": [prefix], "subgroupIds": [],
            "startsAt": (start + timedelta(hours=11)).isoformat(),
            "endsAt": (start + timedelta(hours=12)).isoformat(),
         })

    payload = {"text": "Tomorrow 18:00 to 19:30 gym"}
    key = uuid4().hex
    with ThreadPoolExecutor(max_workers=2) as pool:
        a, b = tuple(pool.map(lambda _: ask("/events", payload, headers=key), range(2)))
    assert a == b and a["status"] == "created"
    event = a["event"]
    assert event["title"] == "CI Gym"
    assert event["interval"]["startsAt"] == (start + timedelta(hours=18)).isoformat()
    assert ask("/events", payload, headers=key) == a
    assert ask("/events", {"text": "Other content"}, headers=key, expected=(409,))["code"] == "idempotency_conflict"
    assert ask("/events", {"text": "Tomorrow 18:00 gym"}, headers=uuid4().hex)["status"] == "needsClarification"
    assert ask("/events", payload, token=other, headers=key)["event"]["id"] != event["id"]
    call(api, f"/planner/events/{event['id']}", token=other, expected=(404,))
    calendar = call(api, f"/me/calendar?{qs}", token=original)
    assert [i["sourceId"] for i in calendar["items"] if i["kind"] == "personalEvent"] == [event["id"]]
    assert any(i["kind"] == "lesson" and i["sourceId"] == prefix for i in calendar["items"])

    def propose():
        return ask("/proposals", {
            "text": "120 minutes selected work and another task. Tomorrow 09:00–11:00 busy. At most 90 minutes daily.",
            "from": start.isoformat(), "to": end.isoformat(),
        })["proposal"]

    draft = propose()
    assert len(draft["draftTasks"]) == 2
    assert not call(api, "/planner/tasks", token=original)["items"]
    selected = [x for x in draft["items"] if x["title"] == "CI draft selected"]
    assert len(selected) >= 2
    assert all(x["startsAt"] >= (start + timedelta(hours=12)).isoformat() for x in selected)
    daily = {}
    for x in draft["items"]:
        t0, t1 = (datetime.fromisoformat(x[k]) for k in ("startsAt", "endsAt"))
        daily[t0.date()] = daily.get(t0.date(), timedelta()) + (t1 - t0)
    assert max(daily.values()) <= timedelta(minutes=90)

    def confirm(proposal, items, cmd_key, expected=(200,)):
        return call(api, f"/planner/proposals/{proposal['id']}/confirm", token=original,
                    body={"itemIds": [x["itemId"] for x in items], "revision": proposal["revision"]},
                    idempotency_key=cmd_key, expected=expected)

    # Interfere with the last of two selected blocks. Confirm must leave the first one untouched.
    obstruction = call(api, "/planner/events", token=original, expected=(201,), body={
        "title": "CI conflicting event",
        "interval": {"kind": "timed", "startsAt": selected[1]["startsAt"], "endsAt": selected[1]["endsAt"]},
    })
    assert confirm(draft, selected[:2], uuid4().hex, expected=(409,))["code"] == "slot_conflict"
    assert not call(api, "/planner/tasks", token=original)["items"]
    assert all(i["kind"] != "studyBlock" for i in call(api, f"/me/calendar?{qs}", token=original)["items"])
    call(api, f"/planner/events/{obstruction['id']}?revision={obstruction['revision']}",
         token=original, method="DELETE", expected=(204,))

    selection = selected[:2]
    confirm_key = uuid4().hex
    committed = confirm(draft, selection, confirm_key)
    assert committed == confirm(draft, list(reversed(selection)), confirm_key)
    assert len(committed["createdTaskIds"]) == 1 and len(committed["blockIds"]) == 2
    tasks = call(api, "/planner/tasks", token=original)["items"]
    assert [t["title"] for t in tasks] == ["CI draft selected"]
    calendar = call(api, f"/me/calendar?{qs}", token=original)
    assert len([i for i in calendar["items"] if i["kind"] == "studyBlock" and i["title"] == tasks[0]["title"]]) == 2
    call(api, "/session", method="DELETE", token=original, expected=(204,))
    ask("/events", payload, headers=key, expected=(401,))
    print("PASS live Gateway, SSO, AI Call, PostgreSQL Planner: events, concurrent replay, draft, conflict rollback and subset confirmation.")


if __name__ == "__main__":
    run()
