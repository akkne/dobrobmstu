import asyncio
import json
from datetime import timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
import pytest
from conftest import NOW

from ai_call_service.domain.errors import ServiceError
from ai_call_service.domain.models import Operation, Plan
from ai_call_service.infrastructure.ai_context import ContextProjections

USER = UUID(int=1)


def reply(payload, *, bad_source=False):
    start = NOW + timedelta(hours=1)
    version = 2
    fact = {
        "source": "scheduling",
        "entityType": "lesson",
        "entityId": "math",
        "entityVersion": version,
        "data": {
            "id": "math",
            "startsAt": start.isoformat(),
            "endsAt": (start + timedelta(hours=1)).isoformat(),
            "title": payload["groupId"],
            "room": None,
            "status": "scheduled",
            "revision": version,
        },
    }
    return {
        "facts": [fact],
        "sources": [
            {
                "source": "scheduling",
                "kind": "lesson",
                "id": "math",
                "version": version + bad_source,
                "href": "/internal/v1/context/lesson/math",
            }
        ],
        "completeness": {
            "mode": "owner",
            "historyComplete": False,
            "hasVersionGaps": False,
            "observedFrom": None,
        },
    }


async def test_context_checks_transport_and_keeps_concurrent_sessions_separate():
    async def serve(request):
        await asyncio.sleep(0)
        payload = json.loads(request.content)
        assert request.url.path == "/internal/v1/context/query"
        assert request.headers["X-Context-Key"] == "test-secret"
        assert payload["intent"] == "nextLesson"
        if payload["groupId"] == "alice":
            assert request.headers["Authorization"] == "Bearer alice"
            assert request.headers["Cookie"] == ""
            assert request.headers["Accept-Language"] == "en"
        else:
            assert "Authorization" not in request.headers
            assert request.headers["Cookie"] == "__Host-sso=bob"
            assert request.headers["Accept-Language"] == "ru"
        return httpx.Response(200, json=reply(payload), headers={"Set-Cookie": "__Host-sso=trap"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(serve)) as client:
        context = ContextProjections(
            client, "http://context", "test-secret", 1, ZoneInfo("Europe/Moscow")
        )
        plan = Plan(Operation.NEXT_LESSON)
        a, b = await asyncio.gather(
            context.for_session("Bearer alice", None, "en").read(USER, "alice", plan, NOW),
            context.for_session(None, "bob", "ru").read(USER, "bob", plan, NOW),
        )
        assert a.lessons[0].title == "alice" and b.lessons[0].title == "bob"
        assert (
            await context.for_session("Bearer alice", None, "en").read(USER, "alice", plan, NOW)
        ).lessons[0].title == "alice"


@pytest.mark.parametrize(
    ("status", "code", "expected"),
    [
        (401, "unauthorized", "unauthorized"),
        (404, "hidden", "not_found"),
        (503, "read_unavailable", "context_unavailable"),
        (200, "", "context_unavailable"),
    ],
)
async def test_context_rejects_failures_and_mismatched_sources(status, code, expected):
    def serve(request):
        payload = json.loads(request.content)
        return httpx.Response(
            status, json=reply(payload, bad_source=True) if status == 200 else {"code": code}
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(serve)) as client:
        session = ContextProjections(
            client, "http://context", "test-secret", 1, ZoneInfo("Europe/Moscow")
        ).for_session("Bearer valid", None, "en")
        with pytest.raises(ServiceError, match=expected):
            await session.read(USER, "g1", Plan(Operation.NEXT_LESSON), NOW)
