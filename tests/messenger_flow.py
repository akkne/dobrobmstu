"""Exercise the Gateway, SSO, Kafka, MongoDB and Redis in a Messenger Compose project."""

import argparse
import json
import secrets
import time
from contextlib import ExitStack, contextmanager
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4


def call(method, url, *, body=None, headers=None, expected=200):
    data = json.dumps(body).encode() if body is not None else None
    request = Request(url, method=method, data=data, headers={"Content-Type": "application/json", **(headers or {})})
    try:
        response = urlopen(request, timeout=15)
    except HTTPError as exc:
        response = exc
    with response:
        allowed = (expected,) if isinstance(expected, int) else expected
        if response.status not in allowed:
            raise RuntimeError(f"{method} {url}: expected {allowed}, received {response.status}")
        raw = response.read()
        return response.status, json.loads(raw) if raw else None


def wait_ready(url, expected=200):
    deadline = time.monotonic() + 90
    while True:
        try:
            call("GET", url, expected=expected)
            return
        except (OSError, RuntimeError):
            if time.monotonic() >= deadline:
                raise
            time.sleep(1)


@contextmanager
def account(api):
    email = f"messenger-{uuid4().hex}@example.test"
    password = secrets.token_urlsafe(24)
    _, profile = call("POST", api + "/users", body={"email": email, "displayName": "Messenger smoke", "password": password}, expected=201)
    _, session = call("POST", api + "/session", body={"login": email, "password": password})
    headers = {"Authorization": "Bearer " + session["accessToken"]}
    try:
        yield profile["id"], headers
    finally:
        call("DELETE", api + "/users/me", body={"password": password}, headers=headers, expected=204)


def command_result(messenger, command, actor):
    url = f"{messenger}/commands/{command}"
    deadline = time.monotonic() + 30
    while True:
        status, result = call("GET", url, headers=actor, expected=(200, 404))
        if status == 200:
            assert result["commandId"] == command
            return result
        if time.monotonic() >= deadline:
            raise TimeoutError(f"Command {command} has no result")
        time.sleep(0.15)


def saved_count(service):
    with urlopen(service + "/metrics", timeout=10) as response:
        for line in response.read().decode().splitlines():
            if line.startswith("messenger_messages_saved_total "):
                return int(line.split()[1])
    raise AssertionError("Missing saved-message metric")


def run(gateway, service=None):
    api = gateway.rstrip("/") + "/api/v1"
    messenger = api + "/messenger"
    conversations = messenger + "/conversations"
    wait_ready(gateway.rstrip("/") + "/health/ready")
    if service:
        wait_ready(service + "/health/ready")
    wait_ready(conversations, expected=401)
    errors = [call("GET", conversations, headers={"Accept-Language": lang}, expected=401)[1] for lang in ("ru", "en")]
    assert errors[0]["code"] == errors[1]["code"] and errors[0]["message"] != errors[1]["message"]
    with ExitStack() as stack:
        author_id, author = stack.enter_context(account(api))
        recipient_id, recipient = stack.enter_context(account(api))
        _, outsider = stack.enter_context(account(api))
        create_headers = {**author, "Idempotency-Key": str(uuid4())}
        _, create = call("POST", conversations, body={"memberIds": [recipient_id]}, headers=create_headers, expected=202)
        result = command_result(messenger, create["commandId"], author)
        assert result["status"] == "applied"
        conversation_id = result["resourceId"]
        _, own = call("GET", conversations, headers=recipient)
        assert conversation_id in [item["id"] for item in own["items"]]
        _, outside = call("GET", conversations, headers=outsider)
        assert conversation_id not in [item["id"] for item in outside["items"]]

        history = f"{conversations}/{conversation_id}/messages"
        send_url = history + "/" + str(uuid4())
        body = {"text": "Первая пара · First class"}
        before = saved_count(service) if service else None
        _, first = call("PUT", send_url, body=body, headers=author, expected=202)
        _, duplicate = call("PUT", send_url, body=body, headers=author, expected=202)
        assert first["commandId"] == duplicate["commandId"]
        result = command_result(messenger, first["commandId"], author)
        assert result["status"] == "applied"
        call("GET", f"{messenger}/commands/{first['commandId']}", headers=recipient, expected=404)
        _, conflict = call("PUT", send_url, body={"text": "Changed"}, headers=author, expected=202)
        rejected = command_result(messenger, conflict["commandId"], author)
        assert rejected["status"] == "rejected" and rejected["code"] == "idempotency_conflict"
        assert command_result(messenger, first["commandId"], author) == result

        call("GET", history, headers=outsider, expected=404)
        _, denied = call("PUT", history + "/" + str(uuid4()), body=body, headers=outsider, expected=202)
        assert command_result(messenger, denied["commandId"], outsider)["status"] == "rejected"
        _, page = call("GET", history + "?limit=1", headers=recipient)
        message, = page["items"]
        assert (message["id"], message["seq"], message["authorId"], message["text"]) == (result["resourceId"], 1, author_id, body["text"])
        _, remaining = call("GET", history + "?cursor=1", headers=recipient)
        assert remaining["items"] == []
        if service:
            assert saved_count(service) == before + 1
    print("Messenger passed: SSO, command receipts, duplicate delivery, history, member isolation and RU/EN errors.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("gateway")
    parser.add_argument("--service", help="internal Messenger URL for readiness and metrics on an isolated test stack")
    args = parser.parse_args()
    run(args.gateway, args.service)
