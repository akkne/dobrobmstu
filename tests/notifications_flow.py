"""Run only on the disposable stack with infra/compose/tests/notifications/compose.yaml."""

import json
import secrets
import subprocess
import sys
import time
from datetime import UTC, datetime, timedelta
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlsplit
from urllib.request import urlopen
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
            urlopen(api + prefs, timeout=2).close()
        except HTTPError as error:
            return error.code == 401
        except (URLError, ConnectionError):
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

        def callback(action, expected):
            request(
                fixture,
                "POST",
                "/incoming-callback",
                200,
                {
                    "message": {"chat": {"type": "private", "id": chat}},
                    "from": {"id": chat, "language_code": "en"},
                    "id": "test-" + action,
                    "data": action + ":en",
                },
            )
            until(
                lambda: any(
                    expected in sent["text"]
                    for sent in request(fixture, "GET", "/sent", 200)[0]
                    if sent["chat_id"] == chat
                )
            )

        callback("language", "Fixture group")
        callback("continue", "Class schedules and notifications")
        callback("help", "Manage notification types and reminder times")
        assert not request(api, "GET", link, 200, headers=second)[0]["linked"]
        devices = {}
        for platform, language, sound in [
            ("ios", "ru", True),
            ("android", "en", False),
        ]:
            path = "/notifications/devices/" + str(uuid4())
            device = {
                "platform": platform,
                "token": f"ExpoPushToken[{uuid4().hex}]",
                "language": language,
                "sound": sound,
            }
            me("PUT", path, 200, device)
            devices[path] = device

        def push_history():
            return request(fixture, "GET", "/pushes", 200)[0]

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

        def publish(records):
            subprocess.run(
                [
                    "docker",
                    "compose",
                    "--project-directory",
                    ".",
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

        publish(records)

        def messages():
            return [
                x["text"]
                for x in request(fixture, "GET", "/sent", 200)[0]
                if x["chat_id"] == chat
            ]

        until(lambda: marker["text"] in messages())
        until(
            lambda: (
                {x["text"] for x in me("GET", "/notifications")}
                == {marker["text"], withdrawal["text"]}
            )
        )
        saved["types"]["event"]["leadMinutes"] = 180
        saved["types"]["classStart"]["leadMinutes"] = 180
        me("PUT", prefs, 200, saved)
        until(lambda: due["text"] in messages() and corrected["text"] in messages())
        received = me("GET", "/notifications")
        assert sorted(x["text"] for x in received) == sorted(
            [due["text"], marker["text"], corrected["text"], withdrawal["text"]]
        )
        assert messages().count(due["text"]) == 1
        entry = next(x for x in received if x["text"] == due["text"])
        expected_ids = {row["id"] for row in received}
        for device in devices.values():

            def delivered_batch(device=device):
                batch = [
                    push for push in push_history() if push["to"] == device["token"]
                ]
                if len(batch) < len(expected_ids):
                    return False
                assert len(batch) == len(expected_ids)
                assert {push["data"]["noticeId"] for push in batch} == expected_ids
                for push in batch:
                    assert push["data"]["recipientId"] == owner
                    assert push["channelId"] == (
                        "portal-alerts" if device["sound"] else "portal-silent"
                    )
                    assert push["body"] == (
                        "Новое уведомление в портале"
                        if device["language"] == "ru"
                        else "New portal notification"
                    )
                return True

            until(delivered_batch)
        assert me("GET", "/notifications/" + entry["id"])["text"] == due["text"]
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
        rules = me("GET", prefs)
        for rule in rules["types"].values():
            rule["enabled"] = False
        rules = me("PUT", prefs, 200, rules)
        batch = [event(kind) for kind in rules["types"]]
        batch_texts = {record["text"] for record in batch}
        barrier = event("event", recipient=other)
        publish([*batch, barrier])
        until(
            lambda: (
                barrier["text"]
                in {
                    item["text"]
                    for item in request(
                        api, "GET", "/notifications", 200, headers=second
                    )[0]
                }
            )
        )
        assert batch_texts.isdisjoint(
            row["text"] for row in me("GET", "/notifications")
        )
        assert batch_texts.isdisjoint(messages())

        for rule in rules["types"].values():
            rule["enabled"] = True
        me("PUT", prefs, 200, rules)
        until(lambda: batch_texts.issubset(messages()))
        entries = [
            row for row in me("GET", "/notifications") if row["text"] in batch_texts
        ]
        assert len(entries) == len(batch) == 6
        ids = {row["id"] for row in entries}
        expected_pairs = {
            (notice_id, device["token"])
            for notice_id in ids
            for device in devices.values()
        }

        def all_types_delivered():
            pairs = [
                (push["data"]["noticeId"], push["to"])
                for push in push_history()
                if push["data"]["noticeId"] in ids
            ]
            assert len(pairs) == len(set(pairs))
            return set(pairs) == expected_pairs

        until(all_types_delivered)
        me("DELETE", link, 204)
        assert not me("GET", link)["linked"]
        ios, android = devices
        me("DELETE", ios, 204)
        final_events = [event("deadline"), event("digest")]
        publish(final_events)

        def after_unlink():
            feed = me("GET", "/notifications")
            expected = {
                row["id"]
                for row in feed
                if row["text"] in [item["text"] for item in final_events]
            }
            if len(expected) != 2:
                return False
            delivered = [
                push for push in push_history() if push["data"]["noticeId"] in expected
            ]
            if len(delivered) < 2:
                return False
            assert {push["to"] for push in delivered} == {devices[android]["token"]}
            assert {push["data"]["noticeId"] for push in delivered} == expected
            return True

        until(after_unlink)
        assert not any(item["text"] in messages() for item in final_events)
        me("DELETE", android, 204)
        print(
            "SSO link, ownership, revision conflict, Kafka replay, lead time, Telegram send, iOS/Android push adapter, feed/read and unlink passed."
        )
    finally:
        for headers, secret in [(auth, password), (second, other_password)]:
            request(api, "DELETE", "/users/me", 204, {"password": secret}, headers)


if __name__ == "__main__":
    run()
