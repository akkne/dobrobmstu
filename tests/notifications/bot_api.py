"""Private Bot API stand-in for the disposable Compose test project."""

import json
import threading
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

updates, sent = [], []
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
        if self.path == "/internal/v1/telegram/groups":
            request = Request(
                "http://sso:8080/internal/v1/telegram/profile",
                headers={"Authorization": self.headers.get("Authorization", "")},
            )
            try:
                with urlopen(request, timeout=5) as response:
                    self.reply({"userId": json.load(response)["id"], "groups": []})
            except HTTPError as error:
                self.reply({}, status=error.code)
            return
        with lock:
            self.reply(sent)

    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        method = self.path.rsplit("/", 1)[-1]
        if method == "getUpdates":
            time.sleep(0.2)
        with lock:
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
