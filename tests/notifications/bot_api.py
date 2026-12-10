"""Private Bot API stand-in for the disposable Compose test project."""

import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

updates, sent, pushes = [], [], []
retried = set()
lock = threading.Lock()


class BotApi(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def reply(self, body, status=200):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.startswith("/internal/v1/telegram/schedule-groups?"):
            self.reply([{"id": "fixture", "name": "Fixture group"}])
            return
        if self.path == "/internal/v1/telegram/groups":
            request = Request(
                "http://sso:8080/internal/v1/telegram/profile",
                headers={"Authorization": self.headers.get("Authorization", "")},
            )
            try:
                with urlopen(request, timeout=5) as response:
                    self.reply(
                        {"userId": json.load(response)["id"], "groups": ["fixture"]}
                    )
            except HTTPError as error:
                self.reply({}, status=error.code)
            return
        with lock:
            self.reply(pushes if self.path == "/pushes" else sent)

    def do_POST(self):
        if self.headers.get("Transfer-Encoding") == "chunked":
            body = bytearray()
            while size := int(self.rfile.readline().split(b";", 1)[0], 16):
                body.extend(self.rfile.read(size))
                self.rfile.readline()
            self.rfile.readline()
        else:
            body = self.rfile.read(int(self.headers["Content-Length"]))
        data = json.loads(body)
        method = self.path.rsplit("/", 1)[-1]
        if method == "getUpdates":
            time.sleep(0.2)
        with lock:
            if self.path == "/api/v2/push/send":
                pushes.append(data)
                self.reply({"data": {"status": "ok", "id": str(uuid4())}})
                return
            if self.path == "/api/v2/push/getReceipts":
                self.reply(
                    {"data": {ticket: {"status": "ok"} for ticket in data["ids"]}}
                )
                return
            result = True
            if method == "getMe":
                result = {"id": 123, "username": "NotificationFixtureBot"}
            elif method == "getUpdates":
                result = [u for u in updates if u["update_id"] >= data["offset"]]
            elif method == "sendMessage":
                text = data["text"]
                if text.startswith("Retry fixture ") and text not in retried:
                    retried.add(text)
                    self.reply(
                        {
                            "ok": False,
                            "error_code": 429,
                            "parameters": {"retry_after": 1},
                        }
                    )
                    return
                sent.append(data)
            elif method in {"incoming", "incoming-callback"}:
                kind = "message" if method == "incoming" else "callback_query"
                updates.append({"update_id": len(updates) + 1, kind: data})
            self.reply({"ok": True, "result": result})


ThreadingHTTPServer(("0.0.0.0", 8080), BotApi).serve_forever()
