import asyncio
import json

import httpx
import pytest

from ai_call_service.http import app as assistant_app


@pytest.mark.parametrize("first_show_status", [200, 503])
async def test_startup_probes_ollama_without_inbound_requests(
    monkeypatch, settings, first_show_status
):
    started = asyncio.Event()
    warmed = asyncio.Event()
    requests: list[str] = []
    real_client = httpx.AsyncClient

    async def handle(request):
        assert request.url.host == "ollama"
        requests.append(request.url.path)
        if request.url.path == "/api/show":
            started.set()
            return httpx.Response(
                first_show_status,
                json={
                    "model_info": {"general.parameter_count": 4_000_000_000},
                    "capabilities": ["completion", "tools"],
                },
            )
        assert request.url.path == "/api/chat"
        assert json.loads(request.content)["keep_alive"] == -1
        if requests.count("/api/chat") == 11:
            warmed.set()
        question = json.loads(request.content)["messages"][-1]["content"]
        operation = {
            "Кто ведёт мою следующую пару?": "next_lesson_teacher",
            "Who teaches my next class?": "next_lesson_teacher",
            "Распредели мою учебную нагрузку на эту неделю.": "workload_plan",
            "Add a personal event to my calendar.": "create_event",
            "Как планировщик распределяет задачи по свободному времени?": "feature_help",
        }.get(question, "unsupported")
        return httpx.Response(
            200,
            json={
                "done": True,
                "done_reason": "stop",
                "message": {
                    "content": json.dumps({"operation": operation, "day": None}, ensure_ascii=False)
                },
            },
        )

    monkeypatch.setenv("AI_DATABASE_URL", settings.database_url)
    monkeypatch.setenv("LLM_BASE_URL", settings.llm_url)
    monkeypatch.setenv("OLLAMA_KEEP_ALIVE", "-1")
    monkeypatch.setattr(
        assistant_app.httpx,
        "AsyncClient",
        lambda **kwargs: real_client(transport=httpx.MockTransport(handle), **kwargs),
    )
    app = assistant_app.create_app()
    async with app.router.lifespan_context(app):
        await asyncio.wait_for(started.wait(), timeout=2)
        if first_show_status == 200:
            await asyncio.wait_for(warmed.wait(), timeout=2)
            assert requests == ["/api/show", *["/api/chat"] * 11]
        else:
            assert requests == ["/api/show"]
