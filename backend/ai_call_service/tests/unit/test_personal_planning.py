import asyncio
import json
from datetime import UTC, datetime
from typing import ClassVar

import httpx
import pytest
from conftest import NOW

from ai_call_service.domain.errors import ServiceError
from ai_call_service.planning.contracts import EventDraft, ProposalRequest
from ai_call_service.planning.dates import Ambiguous
from ai_call_service.planning.planner_http import PlannerHttp
from ai_call_service.planning.service import Planning, event_input

TEXT = "Завтра с 18:00 до 19:30 тренировка"
EVENT_ID = "d11bf151-2241-4faf-bece-e9ad97705bbd"


def draft(**overrides):
    sample = {
        "title": "Тренировка",
        "description": None,
        "locationText": None,
        "busy": None,
        "kind": "timed",
        "date": {"kind": "days", "offset": 1},
        "start": "18:00:00",
        "end": "19:30:00",
        "durationMinutes": None,
        "timeZone": None,
        "dateEvidence": "Завтра",
        "startEvidence": "18:00",
        "endEvidence": "19:30",
        "allDayEvidence": None,
    }
    return EventDraft.model_validate_json(json.dumps({**sample, **overrides}))


def test_timed_relative_date_uses_saved_timezone():
    event = event_input(draft(), TEXT, datetime(2026, 12, 10, 21, 15, tzinfo=UTC), "Europe/Samara")
    assert event["busy"] is True
    assert event["interval"] == {
        "kind": "timed",
        "startsAt": "2026-12-12T18:00:00+04:00",
        "endsAt": "2026-12-12T19:30:00+04:00",
    }


def test_explicit_all_day_and_month_resolution():
    model = draft(
        title="Конференция",
        kind="allDay",
        start=None,
        end=None,
        date={"kind": "monthDay", "month": 12, "day": 20},
        dateEvidence="20 декабря",
        allDayEvidence="весь день",
    )
    result = event_input(model, "20 декабря весь день конференция", NOW, "Europe/Moscow")
    assert result["interval"] == {
        "kind": "allDay",
        "startDate": "2026-12-20",
        "endDateExclusive": "2026-12-21",
        "timeZone": "Europe/Moscow",
    }


def test_no_implicit_all_day_and_no_invented_duration():
    with pytest.raises(Ambiguous, match="startsAt"):
        event_input(draft(kind="allDay", start=None, end=None), "Завтра тренировка", NOW, "UTC")
    with pytest.raises(Ambiguous, match="endsAt"):
        event_input(
            draft(end=None, durationMinutes=60, endEvidence="18:00"),
            "Завтра в 18:00 тренировка",
            NOW,
            "UTC",
        )


def test_ambiguous_daylight_saving_time_is_not_saved():
    model = draft(
        date={"kind": "date", "date": "2026-11-01"},
        dateEvidence="2026-11-01",
        start="01:30:00",
        startEvidence="01:30",
        end="02:30:00",
        endEvidence="02:30",
    )
    with pytest.raises(Ambiguous):
        event_input(model, "2026-11-01 01:30 to 02:30 training", NOW, "America/New_York")


def test_proposal_requires_offset_and_parses_http_datetime_strings():
    model = ProposalRequest.model_validate(
        {"from": "2026-12-14T00:00:00+03:00", "to": "2026-12-21T00:00:00+03:00"}
    )
    assert model.to.utcoffset() is not None


class Interprets:
    calls: ClassVar[int]

    def __init__(self, bad=False):
        self.calls = 0
        self.bad = bad

    async def event(self, text, now, tz, lang):
        self.calls += 1
        await asyncio.sleep(0)
        if self.bad:
            raise ServiceError("model_invalid_response")
        return draft(title=f"Тренировка {self.calls}")


async def test_replay_precedes_model_and_does_not_forward_raw_text():
    receipts = {}
    seen = []

    async def owner(request):
        assert request.headers["Authorization"] == "Bearer original"
        assert request.headers["Accept-Language"] == "ru"
        path = request.url.path
        if path.endswith("preferences"):
            return httpx.Response(200, json={"timeZone": "Europe/Moscow"})
        body = json.loads(request.content) if request.content else {}
        digest = request.headers.get("X-Request-Hash") or body["requestHash"]
        assert TEXT not in request.content.decode()
        assert len(digest) == 64
        key = request.headers["Idempotency-Key"]
        prior = receipts.get(key)
        if prior is not None and prior[0] != digest:
            return httpx.Response(409, json={"code": "idempotency_conflict"})
        seen.append(path)
        if path.endswith("replay") and prior is None:
            await asyncio.sleep(0)
            return httpx.Response(200, json={"status": "missing"})
        if prior is None:
            data = {"status": "created", "event": {**body["event"], "id": EVENT_ID}}
            receipts[key] = (digest, data)
        return httpx.Response(200, json=receipts[key][1])

    model = Interprets()
    async with httpx.AsyncClient(transport=httpx.MockTransport(owner)) as client:
        service = Planning(
            model, PlannerHttp(client, "http://planner", "Bearer original", None, "ru"), NOW
        )
        a, b = await asyncio.gather(
            service.event(TEXT, "same-key"), service.event(TEXT, "same-key")
        )
        assert a == b
        assert model.calls == 2
        assert await service.event(TEXT, "same-key") == a
        assert model.calls == 2
        with pytest.raises(ServiceError, match="idempotency_conflict"):
            await service.event(TEXT + " новая", "same-key")
        assert len(receipts) == 1 and seen[0].endswith("/replay")


async def test_invalid_model_json_cannot_send_create():
    def owner(request):
        if request.url.path.endswith("preferences"):
            return httpx.Response(200, json={"timeZone": "UTC"})
        assert request.url.path.endswith("/replay")
        return httpx.Response(200, json={"status": "missing"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(owner)) as client:
        service = Planning(
            Interprets(bad=True), PlannerHttp(client, "http://planner", None, "cookie", "en"), NOW
        )
        with pytest.raises(ServiceError, match="model_invalid_response"):
            await service.event(TEXT, "key")


async def test_real_structured_adapter_rejects_invalid_json_without_a_write(settings):
    from ai_call_service.infrastructure.ollama import OllamaPlanner
    from ai_call_service.planning.nlp import PlanningNlp

    seen = []

    def peer(request):
        seen.append((request.method, request.url.path))
        if request.url.path.endswith("/replay"):
            return httpx.Response(200, json={"status": "missing"})
        if request.url.path.endswith("/preferences"):
            return httpx.Response(200, json={"timeZone": "Europe/Moscow"})
        if request.url.path == "/api/show":
            return httpx.Response(
                200,
                json={
                    "model_info": {"general.parameter_count": 4_000_000_000},
                    "capabilities": ["completion", "tools"],
                },
            )
        assert request.url.path == "/api/chat"
        assert "Authorization" not in request.headers and "Cookie" not in request.headers
        payload = json.loads(request.content)
        assert payload["format"]["title"] == "EventDraft"
        assert [m["role"] for m in payload["messages"]] == ["system", "user"]
        return httpx.Response(
            200,
            json={
                "done": True,
                "done_reason": "stop",
                "message": {"content": "{invalid"},
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(peer)) as client:
        service = Planning(
            PlanningNlp(OllamaPlanner(client, settings)),
            PlannerHttp(client, "http://planner", "Bearer secret", None, "en"),
            NOW,
        )
        with pytest.raises(ServiceError, match="model_invalid_response"):
            await service.event(TEXT, "test-key")

    assert ("POST", "/internal/v1/planner/events") not in seen


async def test_proposal_resolves_open_busy_range_and_keeps_owner_ids_out_of_model(settings):
    from ai_call_service.infrastructure.ollama import OllamaPlanner
    from ai_call_service.planning.nlp import PlanningNlp

    def peer(request):
        if request.url.path.endswith("/preferences"):
            return httpx.Response(200, json={"timeZone": "Europe/Moscow"})
        if request.url.path == "/api/show":
            return httpx.Response(
                200,
                json={
                    "model_info": {"general.parameter_count": 4_000_000_000},
                    "capabilities": ["completion", "tools"],
                },
            )
        if request.url.path == "/api/chat":
            raw = json.loads(request.content)
            assert raw["format"]["title"] == "PlanDraft"
            assert raw["options"]["num_predict"] == settings.planning_output_tokens
            output = {
                "newTasks": [
                    {
                        "title": "Отчёт",
                        "estimatedMinutes": 120,
                        "priority": "normal",
                        "category": "homework",
                        "subjectHint": "физике",
                        "due": {
                            "date": {"kind": "weekday", "weekday": 5, "nextWeek": False},
                            "time": None,
                        },
                    }
                ],
                "existingTitles": [],
                "additionalBusyIntervals": [
                    {
                        "kind": "after",
                        "date": {"kind": "days", "offset": 1},
                        "start": "16:00:00",
                        "end": None,
                    }
                ],
                "allowedWindows": [],
                "dailyLimits": [{"date": None, "minutes": 60}],
                "clarifications": [],
            }
            return httpx.Response(
                200,
                json={
                    "done": True,
                    "done_reason": "stop",
                    "message": {"content": json.dumps(output)},
                },
            )
        assert request.url.path == "/api/v1/planner/proposals"
        payload = json.loads(request.content)
        assert payload["additionalBusyIntervals"] == [
            {
                "startsAt": "2026-12-10T16:00:00+03:00",
                "endsAt": "2026-12-11T00:00:00+03:00",
            }
        ]
        assert payload["newTasks"] == [
            {
                "title": "Отчёт",
                "estimatedMinutes": 120,
                "priority": "normal",
                "category": "homework",
                "subjectHint": "физике",
                "due": {"kind": "date", "date": "2026-12-11", "timeZone": "Europe/Moscow"},
            }
        ]
        assert payload["dailyLimits"] == [{"date": None, "minutes": 60}]
        return httpx.Response(201, json={"status": "draft", "id": EVENT_ID})

    async with httpx.AsyncClient(transport=httpx.MockTransport(peer)) as client:
        service = Planning(
            PlanningNlp(OllamaPlanner(client, settings)),
            PlannerHttp(client, "http://planner", "Bearer secret", None, "ru"),
            NOW,
        )
        result = await service.proposal(
            ProposalRequest.model_validate(
                {
                    "from": "2026-12-09T00:00:00+03:00",
                    "to": "2026-12-13T00:00:00+03:00",
                    "text": "До пятницы два часа на отчёт по физике. Завтра после 16:00 занят. Не больше часа в день.",
                }
            )
        )
        assert result["status"] == "draft"
