import argparse
import hashlib
import hmac
import json
import os
import secrets
import socket
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SECRET = "smoke-webhook-secret-synthetic"
received: list[bytes] = []


class Receiver(BaseHTTPRequestHandler):
    def do_POST(self):
        raw = self.rfile.read(int(self.headers["Content-Length"]))
        expected = (
            "sha256=" + hmac.new(SECRET.encode(), raw, hashlib.sha256).hexdigest()
        )

        if not hmac.compare_digest(
            self.headers.get("X-Webhook-Signature", ""),
            expected,
        ):
            self.send_response(400)
        else:
            received.append(raw)
            self.send_response(503 if len(received) == 1 else 204)

        self.end_headers()

    def log_message(self, *_):
        return


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))

        return sock.getsockname()[1]


def wait_for(check, seconds=45):
    deadline = time.monotonic() + seconds

    while time.monotonic() < deadline:
        if check():
            return

        time.sleep(0.2)

    raise AssertionError("Timed out waiting for deployment condition")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--host-db",
        action="store_true",
        help="Use a temporary host bind mount when Docker disk is full",
    )
    args = parser.parse_args()
    temporary = tempfile.TemporaryDirectory(prefix=".smoke-", dir=ROOT)
    public_port, service_port = free_port(), free_port()
    organizer_key = secrets.token_hex(32)
    env = {
        **os.environ,
        "PUBLIC_PORT": str(public_port),
        "SERVICE_PORT": str(service_port),
        "ORGANIZER_KEY": organizer_key,
        "DATASET": "small",
        "DATA_SEED": "42",
        "WEBHOOK_ALLOW_PRIVATE": "1",
    }
    project = f"volga-smoke-{os.getpid()}"
    command = ["docker", "compose", "-p", project, "-f", str(ROOT / "compose.yaml")]

    dev_override = Path(temporary.name) / "compose.dev.json"
    dev_override.write_text(
        json.dumps(
            {
                "services": {
                    "api": {"extra_hosts": ["host.docker.internal:host-gateway"]},
                    "worker": {
                        "extra_hosts": ["host.docker.internal:host-gateway"],
                    },
                },
            },
        ),
    )
    command.extend(["-f", str(dev_override)])

    if args.host_db:
        data_path = Path(temporary.name) / "pgdata"
        data_path.mkdir()
        override = Path(temporary.name) / "compose.json"
        override.write_text(
            json.dumps(
                {
                    "services": {
                        "db": {
                            "volumes": [
                                {
                                    "type": "bind",
                                    "source": str(data_path),
                                    "target": "/var/lib/postgresql/data",
                                }
                            ]
                        }
                    }
                },
            ),
        )
        command.extend(["-f", str(override)])

    def compose(*args):
        result = subprocess.run(
            [*command, *args],
            cwd=ROOT,
            env=env,
            text=True,
            capture_output=True,
        )

        if result.returncode:
            raise RuntimeError(result.stdout + result.stderr)

        return result.stdout

    def request(
        path,
        body=None,
        *,
        service=False,
        headers=None,
        method=None,
        expected=200,
        service_auth=True,
    ):
        port = service_port if service else public_port
        hdr = {"Content-Type": "application/json", **(headers or {})}

        if service and service_auth:
            hdr["X-Organizer-Key"] = organizer_key

        req = urllib.request.Request(
            f"http://127.0.0.1:{port}{path}",
            data=json.dumps(body).encode() if body is not None else None,
            headers=hdr,
            method=method,
        )

        try:
            response = urllib.request.urlopen(req, timeout=15)
        except urllib.error.HTTPError as error:
            response = error

        with response:
            raw = response.read()
            assert response.status == expected, (path, response.status, raw.decode())

            return json.loads(raw) if raw else None

    receiver = ThreadingHTTPServer(("0.0.0.0", 0), Receiver)
    thread = threading.Thread(target=receiver.serve_forever, daemon=True)
    thread.start()

    try:
        compose("up", "--build", "-d", "--wait", "--wait-timeout", "90")
        assert request("/health")["status"] == "ok"

        request("/health", service=True, service_auth=False, expected=403)
        request(
            "/clock",
            {"mode": "fixed", "fixed": "2026-09-01T00:00:00+00:00"},
            service=True,
            method="PUT",
        )
        token = request(
            "/auth/token",
            {"username": "student1", "password": "volga-demo"},
        )["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        assert len(request("/schedule/rooms", headers=headers)) == 18

        sid = request(
            "/webhooks",
            {
                "url": f"http://host.docker.internal:{receiver.server_port}/events",
                "secret": SECRET,
            },
            headers=headers,
            expected=201,
        )["id"]
        ticket = request(
            "/tickets",
            {"service_id": "it", "text": "Smoke persistence"},
            headers={**headers, "Idempotency-Key": "smoke"},
            expected=201,
        )
        wait_for(lambda: len(received) == 1)
        deliveries = request("/deliveries", service=True)
        assert deliveries[0]["attempts"] == 1 and not deliveries[0]["delivered"]

        compose("restart", "worker")
        request("/clock", {"mode": "advance", "seconds": 3}, service=True, method="PUT")
        wait_for(lambda: len(received) == 2)
        assert (
            received[0] == received[1]
            and json.loads(received[1])["event_id"] == ticket["event_id"]
        )

        wait_for(lambda: request("/deliveries", service=True)[0]["delivered"])
        compose("restart", "db")
        compose("restart", "api", "organizer", "worker")
        compose("up", "-d", "--wait", "--wait-timeout", "90")
        replay = request(
            "/tickets",
            {"service_id": "it", "text": "Smoke persistence"},
            headers={**headers, "Idempotency-Key": "smoke"},
            expected=201,
        )
        assert replay == ticket
        assert (
            len(
                [
                    x
                    for x in request("/tickets", headers=headers)
                    if x["id"] == ticket["id"]
                ],
            )
            == 1
        )

        for name in ("db", "organizer"):
            cid = compose("ps", "-q", name).strip()
            result = subprocess.run(
                [
                    "docker",
                    "inspect",
                    "--format",
                    "{{json .NetworkSettings.Networks}}",
                    cid,
                ],
                text=True,
                capture_output=True,
                check=True,
            )
            expected_networks = {f"{project}_private"}

            if name == "organizer":
                expected_networks.add(f"{project}_management")

            assert set(json.loads(result.stdout)) == expected_networks

        request(
            "/deliveries/replay",
            {"event_id": ticket["event_id"], "subscription_id": sid},
            service=True,
        )
        wait_for(lambda: len(received) == 3)
        assert received[2] == received[0]

        second_token = request(
            "/auth/token",
            {"username": "student1", "password": "volga-demo"},
        )["access_token"]
        request("/auth/logout", {}, headers=headers, expected=204)
        request("/auth/me", headers=headers, expected=401)
        request(
            "/auth/me",
            headers={"Authorization": f"Bearer {second_token}"},
        )

        print(
            "PASS: clean Compose startup, migrations, seed, real HTTP/HMAC, "
            "retry after worker restart, persistent idempotency, repeat "
            "startup, network isolation, replay, server logout",
        )
    except Exception:
        print(compose("logs", "--tail", "60"), flush=True)
        raise
    finally:
        compose("down", "-v", "--remove-orphans")
        receiver.shutdown()
        receiver.server_close()
        temporary.cleanup()


if __name__ == "__main__":
    main()
