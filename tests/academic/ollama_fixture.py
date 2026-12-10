"""Isolated intent fixture. Fixture output is never used as an answer or source."""

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if self.path == "/api/show":
            response = {
                "model_info": {"general.parameter_count": 4_000_000_000},
                "capabilities": ["completion", "tools"],
            }
        elif self.path == "/api/chat":
            messages = body["messages"]
            assert [message["role"] for message in messages] == ["system", "user"]
            assert body["options"]["num_ctx"] == 8192
            assert "tools" not in body
            question = messages[-1]["content"]
            schema = body["format"]["title"]
            if schema == "EventDraft":
                event = {
                    "title": "CI Gym", "description": None, "locationText": None, "busy": True,
                    "kind": "timed", "date": {"kind": "days", "offset": 1}, "start": "18:00:00",
                    "end": "19:30:00" if "19:30" in question else None, "durationMinutes": None,
                    "timeZone": None, "dateEvidence": "Tomorrow", "startEvidence": "18:00",
                    "endEvidence": "19:30" if "19:30" in question else None, "allDayEvidence": None,
                }
                self.reply({"done": True, "done_reason": "stop", "prompt_eval_count": 200,
                            "message": {"content": json.dumps(event)}})
                return
            if schema == "PlanDraft":
                plan = {
                    "newTasks": [
                        {"title": "CI draft selected", "estimatedMinutes": 120, "priority": "normal", "due": None, "category": "prep"},
                        {"title": "CI draft unselected", "estimatedMinutes": 60, "priority": "low", "due": None, "category": "other"},
                    ],
                    "existingTitles": [],
                    "additionalBusyIntervals": [{"kind": "range", "date": {"kind": "days", "offset": 1},
                                                "start": "09:00:00", "end": "11:00:00"}],
                    "allowedWindows": [],
                    "dailyLimits": [{"date": None, "minutes": 90}],
                    "clarifications": [],
                }
                self.reply({"done": True, "done_reason": "stop", "prompt_eval_count": 200,
                            "message": {"content": json.dumps(plan)}})
                return
            operation, day = "unsupported", None
            if question.startswith("Schedule on "):
                operation, day = "schedule_on_date", question.removeprefix("Schedule on ")
            elif question in {"Who teaches my next class?", "Кто ведёт мою следующую пару?"}:
                operation = "next_lesson_teacher"
            elif question == "When is my next class?":
                operation = "next_lesson"
            response = {
                "done": True,
                "done_reason": "stop",
                "prompt_eval_count": 200,
                "message": {"content": json.dumps({"operation": operation, "day": day, "query": None})},
            }
        else:
            self.send_error(404)
            return
        self.reply(response)

    def reply(self, response):
        raw = json.dumps(response).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 11434), Handler).serve_forever()
