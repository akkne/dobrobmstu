import asyncio
import json
from contextlib import asynccontextmanager
from dataclasses import replace
from unittest.mock import AsyncMock
from uuid import uuid4

import httpx
import pytest
from conftest import NOW

from ai_call_service.application.ports import Projections, Sessions
from ai_call_service.http.app import build_app
from ai_call_service.infrastructure.ollama import OllamaPlanner


@pytest.fixture
def assistant(settings):
    @asynccontextmanager
    async def open_client(*, concurrent, queued, timeout_ms):
        entered = asyncio.Queue()
        release = asyncio.Event()
        config = replace(
            settings,
            max_concurrent_requests=concurrent,
            max_queued_requests=queued,
            queue_timeout_ms=timeout_ms,
        )
        sessions = AsyncMock(spec=Sessions)
        sessions.authenticate.return_value = uuid4()
        projections = AsyncMock(spec=Projections)

        async def ollama(request):
            if request.url.path == "/api/show":
                return httpx.Response(
                    200,
                    json={
                        "model_info": {"general.parameter_count": 4_000_000_000},
                        "capabilities": ["completion", "tools"],
                    },
                )
            question = json.loads(request.content)["messages"][-1]["content"]
            operation = {
                "Кто ведёт мою следующую пару?": "next_lesson_teacher",
                "Who teaches my next class?": "next_lesson_teacher",
                "Распредели мою учебную нагрузку на эту неделю.": "workload_plan",
                "Add a personal event to my calendar.": "create_event",
                "Как планировщик распределяет задачи по свободному времени?": "feature_help",
                "Какая у меня оценка по физике?": "unsupported",
            }.get(question, "unsupported")
            if question.startswith("request-"):
                entered.put_nowait(question)
                await asyncio.wait_for(release.wait(), timeout=5)
                operation = "unsupported"
            return httpx.Response(
                200,
                json={
                    "done": True,
                    "done_reason": "stop",
                    "message": {"content": json.dumps({"operation": operation, "day": None})},
                },
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(ollama)) as remote:
            app = build_app(
                config, sessions, projections, OllamaPlanner(remote, config), lambda: NOW
            )
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://assistant"
            ) as client:

                async def ask(number, *, question=None, group_id="g1"):
                    body = {"question": question or f"request-{number}"}
                    if group_id is not None:
                        body["groupId"] = group_id
                    return await client.post(
                        "/api/v1/assistant/questions",
                        json=body,
                    )

                try:
                    yield ask, entered, release
                finally:
                    release.set()

    return open_client


async def test_personal_planner_and_unrelated_questions_are_scoped_in_http_response(assistant):
    async with assistant(concurrent=1, queued=0, timeout_ms=1000) as (ask, _, _):
        workload = await ask(
            1,
            question="Распредели мою учебную нагрузку на эту неделю.",
            group_id=None,
        )
        assert workload.status_code == 200
        assert workload.json()["intent"] == "workload_plan"
        assert "черновик распределения задач" in workload.json()["text"]

        unrelated = await ask(2, question="Какая у меня оценка по физике?", group_id=None)
        assert unrelated.status_code == 200
        assert unrelated.json()["intent"] is None
        assert "распределением учебной нагрузки" in unrelated.json()["text"]


async def test_two_model_requests_run_in_parallel_then_queue_and_reject_overflow(assistant):
    async with assistant(concurrent=2, queued=1, timeout_ms=3000) as (ask, entered, release):
        async with asyncio.TaskGroup() as tasks:
            active = [tasks.create_task(ask(i)) for i in range(2)]
            assert {await asyncio.wait_for(entered.get(), timeout=2) for _ in active} == {
                "request-0",
                "request-1",
            }
            extra = [tasks.create_task(ask(i)) for i in (2, 3)]
            rejected, queued = await asyncio.wait(
                extra, timeout=1, return_when=asyncio.FIRST_COMPLETED
            )
            assert len(rejected) == len(queued) == 1
            response = next(iter(rejected)).result()
            assert response.status_code == 429
            assert response.json()["code"] == "busy"
            assert entered.empty()
            release.set()
        assert all(task.result().status_code == 200 for task in [*active, *queued])
        assert entered.qsize() == 1


@pytest.mark.parametrize("queued", [0, 1])
async def test_busy_when_queue_disabled_or_wait_expires_then_capacity_recovers(assistant, queued):
    async with assistant(concurrent=1, queued=queued, timeout_ms=30) as (ask, entered, release):
        async with asyncio.TaskGroup() as tasks:
            running = tasks.create_task(ask(0))
            assert await asyncio.wait_for(entered.get(), timeout=2) == "request-0"
            response = await ask(1)
            assert response.status_code == 429
            assert response.json()["code"] == "busy"
            assert entered.empty()
            release.set()
        assert running.result().status_code == 200
        assert (await ask(2)).status_code == 200
