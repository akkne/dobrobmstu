"""Run only on the disposable stack with infra/compose/tests/notifications/compose.yaml."""

import json
import secrets
import subprocess
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import urlopen
from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

from gateway_sso import request

api = sys.argv[1].rstrip("/") + "/api/v1"
fixture = "http://127.0.0.1:18092"
chat = uuid4().int % (2**47) + 1
link = "/users/me/telegram-link"
prefs = "/notifications/preferences"


def until(check):
    for _ in range(90):
        result = check()
        if result:
            return result
        time.sleep(0.5)
    raise AssertionError("Timed out waiting for " + check.__name__)


def register():
    email, password = f"notice-{uuid4()}@example.test", secrets.token_urlsafe(24)
    account, _ = request(
        api,
        "POST",
        "/users",
        201,
        {"email": email, "displayName": "Notification test", "password": password},
    )
    session, _ = request(
        api, "POST", "/session", 200, {"login": email, "password": password}
    )
    return (
        account["id"],
        {"Authorization": "Bearer " + session["accessToken"]},
        password,
    )


def run():
    def routes_ready():
        try:
            urlopen(api + link, timeout=2).close()
        except HTTPError as error:
            return error.code == 401
        except URLError:
            return False
        return False

    until(routes_ready)
    owner, auth, password = register()
    other, second, other_password = register()
    try:
        request(api, "GET", prefs, 401)
        request(api, "POST", link, 401)

        def me(method, path, status=200, body=None):
            return request(api, method, path, status, body, auth)[0]

        ticket = me("POST", link, 201)
        code = parse_qs(urlsplit(ticket["url"]).query)["start"][0]
        request(
            fixture,
            "POST",
            "/incoming",
            200,
            {
                "chat": {"type": "private", "id": chat},
                "from": {"id": chat, "language_code": "en"},
                "text": "/start " + code,
            },
        )
        until(lambda: me("GET", link)["linked"])
        request(
            fixture,
            "POST",
            "/incoming-callback",
            200,
            {
                "message": {"chat": {"type": "private", "id": chat}},
                "from": {"id": chat, "language_code": "en"},
                "id": "test-help",
                "data": "help:en",
            },
        )
        until(
            lambda: any(
                "Manage notification types and reminder times" in sent["text"]
                for sent in request(fixture, "GET", "/sent", 200)[0]
                if sent["chat_id"] == chat
            )
        )
        assert not request(api, "GET", link, 200, headers=second)[0]["linked"]
        baseline = me("GET", prefs)
        baseline["types"]["grades"]["enabled"] = False
        saved = me("PUT", prefs, 200, baseline)
        me("PUT", prefs, 409, baseline)
        assert saved["revision"] == baseline["revision"] + 1
        now = datetime.now(UTC)

        def event(kind, recipient=owner, minutes=None):
            body = {
                "eventId": str(uuid4()),
                "recipientId": recipient,
                "type": kind,
                "text": "Test " + str(uuid4()),
                "expiresAt": (now + timedelta(hours=5)).isoformat(),
            }
            if minutes is not None:
                body["scheduledAt"] = (now + timedelta(minutes=minutes)).isoformat()
            return body

        due = event("event", minutes=120)
        muted, grade = event("grades"), event("grades", recipient=other)
        removed = event("classStart", minutes=120)
        removed["group"] = "fixture"
        marker = event("scheduleChange", minutes=120)
        withdrawal = {
            **marker,
            "group": "fixture",
            "removedStart": removed["scheduledAt"],
            "eventId": str(uuid4()),
            "scheduledAt": None,
        }
        marker["text"] = "Retry fixture " + marker["text"]
        revised = event("classStart", minutes=130)
        corrected = {**revised, "version": 2, "text": "Updated room " + str(uuid4())}
        records = [
            muted,
            grade,
            due,
            due,
            removed,
            revised,
            corrected,
            revised,
            withdrawal,
            marker,
        ]
        subprocess.run(
            [
                "docker",
                "compose",
                "--project-directory", ".",
                "exec",
                "-T",
                "kafka",
                "/opt/kafka/bin/kafka-console-producer.sh",
                "--bootstrap-server",
                "kafka:9092",
                "--topic",
                "notifications.events.v1",
                "--sync",
            ],
            input="".join(json.dumps(x) + "\n" for x in records),
            text=True,
            check=True,
        )

        def messages():
            return [
                x["text"]
                for x in request(fixture, "GET", "/sent", 200)[0]
                if x["chat_id"] == chat
            ]

        until(lambda: marker["text"] in messages())
        until(lambda: [x["text"] for x in me("GET", "/notifications")] == [marker["text"]])
        saved["types"]["event"]["leadMinutes"] = 180
        saved["types"]["classStart"]["leadMinutes"] = 180
        me("PUT", prefs, 200, saved)
        until(lambda: due["text"] in messages() and corrected["text"] in messages())
        received = me("GET", "/notifications")
        assert sorted(x["text"] for x in received) == sorted(
            [due["text"], marker["text"], corrected["text"]]
        )
        assert messages().count(due["text"]) == 1
        entry = next(x for x in received if x["text"] == due["text"])
        read = "/notifications/" + entry["id"] + "/read"
        request(api, "PUT", read, 404, headers=second)
        me("PUT", read, 204)
        first = next(
            x["readAt"] for x in me("GET", "/notifications") if x["id"] == entry["id"]
        )
        me("PUT", read, 204)
        assert first and first == next(
            x["readAt"] for x in me("GET", "/notifications") if x["id"] == entry["id"]
        )
        assert (
            request(api, "GET", "/notifications", 200, headers=second)[0][0]["text"]
            == grade["text"]
        )
        me("DELETE", link, 204)
        assert not me("GET", link)["linked"]
        print(
            "SSO link, ownership, revision conflict, Kafka replay, lead time, Telegram send, feed/read and unlink passed."
        )
    finally:
        for headers, secret in [(auth, password), (second, other_password)]:
            request(api, "DELETE", "/users/me", 204, {"password": secret}, headers)


if __name__ == "__main__":
    run()
