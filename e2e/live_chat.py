"""Check the real live-room API and transactional chat in an isolated Compose stack."""

import argparse
import concurrent.futures
import json
import os
import secrets
import subprocess
import time
import uuid
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlparse
from urllib.request import Request, urlopen


def call(base, method, path, headers=None, data=None, expected=(200,)):
    req = Request(base + "/api/v1" + path, method=method, headers={
        "Content-Type": "application/json", **(headers or {})
    }, data=json.dumps(data).encode() if data is not None else None)
    try:
        response = urlopen(req, timeout=16)
    except HTTPError as error:
        response = error
    with response:
        raw = response.read()
        result = json.loads(raw) if raw else None
        if response.status not in expected:
            code = result.get("code") if isinstance(result, dict) else None
            raise RuntimeError(f"{method} {path}: HTTP {response.status} ({code})")
        return response.status, result


def authenticate(base, email, password):
    _, session = call(base, "POST", "/session", data={"login": email, "password": password})
    return {"Authorization": "Bearer " + session["accessToken"]}


COMPOSE = ["docker", "compose", "--project-directory", "."]
if not os.environ.get("COMPOSE_FILE"):
    COMPOSE += [
        "-f", "infra/compose/compose.yaml",
        "-f", "infra/compose/compose.live.yaml",
        "-f", "infra/compose/compose.media.yaml",
    ]


def check_backup(room_id, count):
    # Restore only to a freshly generated test database, then remove that test copy.
    temporary = "chat_restore_" + uuid.uuid4().hex
    script = """
        set -eu
        dump=$(mktemp)
        trap 'rm -f "$dump"' EXIT
        mongodump --quiet --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" \
          --authenticationDatabase admin --db live_lecture_chat --collection messages --query "{\\"roomId\\":{\\"\\$eq\\":{\\"\\$uuid\\":\\"$1\\"}}}" --archive="$dump"
        mongorestore --quiet --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" \
          --authenticationDatabase admin --nsFrom live_lecture_chat.messages --nsTo "$2.messages" --archive="$dump"
        ROOM="$1" RESTORE="$2" N="$3" mongosh --quiet --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" \
          --authenticationDatabase admin --eval '
            const restored = db.getSiblingDB(process.env.RESTORE);
            try {
              const key = {roomId:UUID(process.env.ROOM)};
              const saved = restored.messages.find(key).sort({seq:1}).toArray();
              const live = db.getSiblingDB("live_lecture_chat").messages.find(key).sort({seq:1}).toArray();
              if (saved.length !== Number(process.env.N) || EJSON.stringify(saved) !== EJSON.stringify(live))
                throw Error("restored history differs");
            } finally { restored.dropDatabase(); }'
    """
    subprocess.run([*COMPOSE, "exec", "-T", "live-mongo", "sh", "-ec", script, "--",
                    room_id, temporary, str(count)], check=True, stdout=subprocess.DEVNULL)


def run(base, restart):
    admin = authenticate(base, os.environ["LIVE_TEST_ADMIN_EMAIL"], os.environ["LIVE_TEST_ADMIN_PASSWORD"])
    accounts = []
    host = None
    room_id = str(uuid.uuid4())
    room = "/live-rooms/" + room_id
    try:
        for role in ("teacher", "student"):
            email = f"chat-{uuid.uuid4().hex}@example.test"
            password = secrets.token_hex(18)
            _, user = call(base, "POST", "/admin/users", admin, {
                "role": role, "displayName": role, "email": email, "password": password
            }, (201,))
            accounts.append((user["id"], authenticate(base, email, password)))
        host = accounts[0][1]
        call(base, "PUT", room, host, {"title": "Chat integration"}, (201,))
        invite = call(base, "GET", room + "/invitation", host)[1]
        token = parse_qs(urlparse(invite["url"]).fragment)["invite"][0]
        student = accounts[1][1]
        call(base, "GET", room + "/chat/messages", student, expected=(404,))
        _, admission = call(base, "PUT", room + "/admissions/" + str(uuid.uuid4()), student,
                            {"token": token}, (201,))
        joined = {**student, "X-Live-Admission": admission["admissionToken"]}
        messages = room + "/chat/messages"
        key = messages + "/" + str(uuid.uuid4())
        body = {"text": "same intent"}

        with concurrent.futures.ThreadPoolExecutor(4) as threads:
            results = list(threads.map(lambda _: call(base, "PUT", key, joined, body, (200, 201)), range(4)))
        assert sorted(status for status, _ in results) == [200, 200, 200, 201]
        assert len({msg["id"] for _, msg in results}) == 1
        call(base, "PUT", key, joined, {"text": "changed"}, (409,))
        for i in range(3):
            call(base, "PUT", messages + "/" + str(uuid.uuid4()), host, {"text": f"message {i}"}, (201,))
        all_messages = call(base, "GET", messages, joined)[1]["items"]
        assert [m["seq"] for m in all_messages] == [1, 2, 3, 4]
        assert [m["seq"] for m in call(base, "GET", messages + "?beforeSeq=4&limit=2", host)[1]["items"]] == [2, 3]
        assert call(base, "GET", messages + "?afterSeq=2&limit=1", host)[1]["hasMore"]
        if restart:
            subprocess.run([*COMPOSE, "restart", "live-mongo"], check=True, stdout=subprocess.DEVNULL)
            deadline = time.monotonic() + 40
            while True:
                status, page = call(base, "GET", messages, host, expected=(200, 503))
                if status == 200:
                    assert page["items"] == all_messages
                    break
                if time.monotonic() > deadline:
                    raise RuntimeError("chat did not recover")
                time.sleep(1)
            call(base, "PUT", room + "/presence", host)
            check_backup(room_id, 4)
        path = room + "/participants/" + accounts[1][0]
        if restart:
            subprocess.run([*COMPOSE, "stop", "chat-service"], check=True, stdout=subprocess.DEVNULL)
            try:
                call(base, "GET", messages, host, expected=(502, 503, 504))
                call(base, "PUT", room + "/presence", host)
                call(base, "DELETE", path, host, expected=(202,))
                roster = call(base, "GET", room + "/participants", host)[1]
                assert roster["count"] == 1 and roster["items"][0]["role"] == "host"
            finally:
                subprocess.run([*COMPOSE, "start", "chat-service"], check=True, stdout=subprocess.DEVNULL)
        deadline = time.monotonic() + 30
        while call(base, "DELETE", path, host, expected=(202, 204))[0] == 202:
            if time.monotonic() > deadline:
                raise RuntimeError("participant removal did not finish")
            time.sleep(1)
        call(base, "GET", messages, joined, expected=(403, 404))
        call(base, "PUT", key, joined, body, (403, 404))
        print("Confirmed transactions, idempotency, ordering, pagination and revocation" +
              ("; verified MongoDB restart, backup restore and service isolation" if restart else ""))
    finally:
        if host:
            call(base, "PUT", room + "/end", host, expected=(200, 202, 404))
        for account, _ in accounts:
            call(base, "DELETE", "/admin/users/" + account, admin, expected=(204,))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gateway", default="http://127.0.0.1:8000")
    parser.add_argument("--restart-chat", action="store_true", help="Restart the chat DB and test backup restore on a disposable local stack")
    args = parser.parse_args()
    run(args.gateway.rstrip("/"), args.restart_chat)
