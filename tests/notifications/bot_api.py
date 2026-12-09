"""Private Bot API stand-in for the disposable Compose test project."""

import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

updates, sent = [], []
retried = set()
lock = threading.Lock()


class BotApi(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def reply(self, body):
        data = json.dumps(body).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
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
                result = {"username": "NotificationFixtureBot"}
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
            elif method == "incoming":
                updates.append({"update_id": len(updates) + 1, "message": data})
            self.reply({"ok": True, "result": result})


ThreadingHTTPServer(("0.0.0.0", 8080), BotApi).serve_forever()
