import asyncio
from datetime import UTC, datetime
from uuid import uuid4

import httpx
import pytest

from ai_call_service.domain.errors import ServiceError
from ai_call_service.domain.models import Operation, Plan
from ai_call_service.infrastructure.ai_context import ContextProjections

SECRET = "test-secret-only-" * 3
NOW = datetime(2026, 12, 10, 8, tzinfo=UTC)
USER = uuid4()
GOOD = {
    "facts": {
        "lessons": [
            {
                "id": "lesson",
                "groupId": "group",
                "title": "Algorithms",
                "startsAt": "2026-12-10T10:00:00Z",
                "endsAt": "2026-12-10T11:00:00Z",
                "room": "312",
                "teacherId": "teacher",
            }
        ],
        "teachers": [{"id": "teacher", "displayName": "Professor"}],
    },
    "sources": [{"kind": "lesson", "id": "lesson"}, {"kind": "teacher", "id": "teacher"}],
    "completeness": {"coverageEnd": "2026-12-10T12:00:00Z"},
}


@pytest.mark.asyncio
async def test_concurrent_sessions_are_forwarded_separately_and_cleared() -> None:
    credentials = []

    async def respond(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(0)
        assert request.headers["X-AI-Context-Token"] == SECRET
        credentials.append((request.headers.get("authorization"), request.headers.get("cookie")))
        return httpx.Response(204)

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
        adapter = ContextProjections(client, "http://ai-context", SECRET, 5)

        async def call(authorization: str | None, cookie: str | None) -> None:
            with adapter.session(authorization, cookie):
                await adapter.authorize(USER, "group", NOW)

        await asyncio.gather(call("Bearer first", "ignored"), call(None, "second"))
        with pytest.raises(ServiceError, match="unauthorized"):
            await adapter.authorize(USER, "group", NOW)
    assert set(credentials) == {("Bearer first", None), (None, "__Host-sso=second")}


@pytest.mark.asyncio
async def test_reads_only_typed_verified_facts_and_actual_sources() -> None:
    async def respond(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/internal/v1/context/query"
        assert b"nextLessonTeacher" in request.content
        assert b"Bearer" not in request.content
        return httpx.Response(200, json=GOOD)

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
        adapter = ContextProjections(client, "http://ai-context", SECRET, 5)
        with adapter.session("Bearer first", None):
            result = await adapter.read(USER, "group", Plan(Operation.NEXT_LESSON_TEACHER), NOW)
            assert result.lessons[0].room == "312"
            assert result.teachers[0].id == "teacher"
            with pytest.raises(ServiceError, match="context_unavailable"):
                await adapter.read(USER, "foreign", Plan(Operation.NEXT_LESSON_TEACHER), NOW)


@pytest.mark.parametrize(
    ("status", "code", "expected"),
    [
        (404, "not_found", "not_found"),
        (503, "data_stale", "data_stale"),
        (503, "data_not_synchronized", "data_not_synchronized"),
        (200, "not_found", "context_unavailable"),
        (302, "not_found", "context_unavailable"),
    ],
)
@pytest.mark.asyncio
async def test_distinguishes_unavailable_context_from_projection_state(
    status: int, code: str, expected: str
) -> None:
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda request: httpx.Response(status, json={"code": code}))
    ) as client:
        adapter = ContextProjections(client, "http://ai-context", SECRET, 5)
        with adapter.session("Bearer first", None), pytest.raises(ServiceError, match=expected):
            await adapter.read(USER, "group", Plan(Operation.NEXT_LESSON), NOW)
