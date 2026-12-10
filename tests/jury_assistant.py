#!/usr/bin/env python3
"""Verify that the jury stack answers from its generated schedule."""

import json
import runpy
from datetime import datetime
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request


ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    jury = runpy.run_path(str(ROOT / "infra/runbooks/scripts/jury_demo.py"))
    env = dict(
        line.split("=", 1)
        for line in (ROOT / ".env").read_text().splitlines()
        if line and not line.startswith("#")
    )
    schedule = json.loads((ROOT / jury["DEMO_SCHEDULE"]).read_text())
    group = jury["DEMO_GROUP"]
    lesson = next(
        event
        for item in schedule["groups"]
        if item["name"] == group
        for event in item["events"]
        if event["id"] == "jury-math-1"
    )
    base = jury["GATEWAY"] + "/api/v1"
    ask = base + "/assistant/questions"
    body = {"question": "Когда и где моя следующая пара?"}
    request_json = jury["request_json"]

    try:
        request_json(ask, body)
    except HTTPError as error:
        if error.code != 401:
            raise
    else:
        raise AssertionError("Assistant accepted a request without an SSO session.")

    session = request_json(
        base + "/session",
        {"login": env["JURY_STUDENT_EMAIL"], "password": env["JURY_STUDENT_PASSWORD"]},
    )
    token = session["accessToken"]
    profile = Request(
        base + "/users/me/student-profile",
        method="PATCH",
        data=json.dumps(
            {
                "fullName": "Демо Студент",
                "group": group,
                "studentIdNumber": "JURY-001",
                "studyMode": "fullTime",
            }
        ).encode(),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    local_http = jury["LOCAL_HTTP"]
    with local_http.open(profile, timeout=15):
        pass

    # The first response can take longer than a usual HTTP request on CPU.
    answer_request = Request(
        ask,
        data=json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
    )
    with local_http.open(answer_request, timeout=150) as response:
        reply = json.load(response)
    expected_start = datetime.fromisoformat(lesson["start"])
    assert any(
        source["kind"] == "lesson"
        and datetime.fromisoformat(source["startsAt"].replace("Z", "+00:00"))
        == expected_start
        for source in reply["sources"]
    ), reply
    assert lesson["title"] in reply["text"] and lesson["location"] in reply["text"], reply
    assert reply["action"] is None, reply
    print("Ответ помощника совпал с расписанием. Без сессии получен HTTP 401.")


if __name__ == "__main__":
    main()
