import json
from dataclasses import replace
from datetime import timedelta

import httpx
from conftest import NOW

from ai_call_service.domain.models import Operation, Plan
from ai_call_service.http.app import build_app
from ai_call_service.infrastructure.ai_context import ContextProjections
from ai_call_service.infrastructure.ollama import OllamaPlanner
from ai_call_service.infrastructure.sso import SsoSessions

RECORD = "https://library.bmstu.ru/Catalog/Details/81323"


async def test_library_without_group_and_independent_questions(settings):
    asked = []

    class Planner:
        async def plan(self, question, now, language):
            asked.append(question)
            return Plan(Operation.UNSUPPORTED)

        async def check(self):
            return None

    def peer(request):
        assert request.headers["Authorization"] == "Bearer user"
        if request.url.host == "sso":
            return httpx.Response(
                200,
                json={
                    "id": "4f02444b-4f4a-4c44-8000-000000000000",
                    "role": "student",
                    "disabled": False,
                },
            )
        payload = json.loads(request.content)
        assert "groupId" not in payload and payload["intent"] == "librarySearch"
        assert request.headers["X-Context-Key"] == "test-secret"
        assert request.headers["Accept-Language"] == "en"
        found = payload["query"] == "linear algebra"
        return httpx.Response(
            200,
            json={
                "facts": [
                    {
                        "source": "library",
                        "entityType": "book",
                        "entityId": "bmstu-81323",
                        "entityVersion": 1,
                        "data": {
                            "id": "bmstu-81323",
                            "title": "Линейная алгебра",
                            "authors": ["Козак А. В.", "Пилиди В. С."],
                            "year": 2001,
                            "isbn": "5895221297",
                            "publisher": "Вузовская книга",
                            "subjects": ["математика"],
                            "sourceUrl": RECORD,
                            "accessType": "catalog",
                            "provenance": "test",
                            "retrievedAt": NOW.isoformat(),
                            "version": 1,
                            "withdrawn": False,
                        },
                    }
                ]
                if found
                else [],
                "sources": [
                    {
                        "source": "library",
                        "kind": "book",
                        "id": "bmstu-81323",
                        "version": 1,
                        "href": RECORD,
                    }
                ]
                if found
                else [],
                "completeness": {
                    "mode": "catalog",
                    "historyComplete": False,
                    "hasVersionGaps": False,
                    "observedFrom": None,
                },
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(peer)) as peers:
        context = ContextProjections(peers, "http://context", "test-secret", 1, settings.timezone)
        app = build_app(settings, SsoSessions(peers, "http://sso"), context, Planner(), lambda: NOW)
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app), base_url="http://ai"
        ) as client:
            for question in ("Library: linear algebra", "Library: no result", "What about it?"):
                answer = await client.post(
                    "/api/v1/assistant/questions",
                    json={"question": question},
                    headers={"Authorization": "Bearer user", "Accept-Language": "en"},
                )
                assert answer.status_code == 200, answer.text
                body = answer.json()
                if question == "Library: linear algebra":
                    source = body["sources"][0]
                    assert source["href"] == RECORD and source["groupId"] is None
                else:
                    assert body["sources"] == [] and "Линейная алгебра" not in body["text"]
            assert asked == ["What about it?"]


async def test_long_multibyte_question_is_rejected_before_generation(settings):
    def peer(request):
        assert request.url.path == "/api/show"
        return httpx.Response(
            200,
            json={
                "model_info": {"general.parameter_count": 4_000_000_000},
                "capabilities": ["completion", "tools"],
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(peer)) as peers:
        app = build_app(
            settings,
            _Authenticated(),
            ContextProjections(peers, "http://context", "test-secret", 1, settings.timezone),
            OllamaPlanner(peers, replace(settings, context_provider="context")),
            lambda: NOW,
        )
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app), base_url="http://ai"
        ) as client:
            response = await client.post(
                "/api/v1/assistant/questions",
                json={"question": "Длинный запрос " * 100},
            )
            assert response.status_code == 400
            assert response.json()["code"] == "question_too_long"


class _Authenticated:
    async def authenticate(self, authorization, cookie):
        from uuid import UUID

        return UUID(int=1)


async def test_profile_group_schedule_without_browser_group(settings):
    def peer(request):
        payload = json.loads(request.content)
        assert payload["intent"] == "nextLessonTeacher" and "groupId" not in payload
        assert request.headers["Cookie"] == "__Host-sso=student"
        return httpx.Response(
            200,
            json={
                "groupId": "ИУ5-12/4",
                "catalogLessons": [
                    {
                        "id": "entry:20261210",
                        "title": "Семинар",
                        "startsAt": NOW.isoformat(),
                        "endsAt": (NOW + timedelta(hours=1)).isoformat(),
                        "room": "201",
                        "teacher": "Иванов",
                    }
                ],
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(peer)) as peers:
        context = ContextProjections(peers, "http://context", "test-secret", 1, settings.timezone)
        app = build_app(settings, _Authenticated(), context, None, lambda: NOW)
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app), base_url="http://ai"
        ) as client:
            response = await client.post(
                "/api/v1/assistant/questions",
                json={"question": "Кто ведёт мою следующую пару?"},
                headers={"Cookie": "__Host-sso=student"},
            )
        assert response.status_code == 200
        assert "Иванов" in response.json()["text"]
        assert response.json()["sources"][0]["groupId"] == "ИУ5-12/4"


async def test_time_management_question_answers_from_session_context(settings):
    start = NOW + timedelta(hours=1)

    def peer(request):
        assert request.headers["Authorization"] == "Bearer learner"
        assert json.loads(request.content) == {"intent": "timeAdvice"}
        return httpx.Response(
            200,
            json={
                "from": NOW.isoformat(),
                "to": (NOW + timedelta(days=2)).isoformat(),
                "groupName": "МТ2-91",
                "advice": {
                    "timeZone": "Europe/Moscow",
                    "taskCount": 1,
                    "breakMinutes": 10,
                    "nearestDueAt": None,
                    "remainingMinutes": 0,
                    "suggestions": [
                        {
                            "title": "Подготовить доклад",
                            "startsAt": start.isoformat(),
                            "endsAt": (start + timedelta(minutes=45)).isoformat(),
                        }
                    ],
                },
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(peer)) as peers:
        context = ContextProjections(peers, "http://context", "test-secret", 1, settings.timezone)
        app = build_app(settings, _Authenticated(), context, None, lambda: NOW)
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app), base_url="http://ai"
        ) as client:
            for lang, question in [
                ("ru", "Как мне лучше распределить время?"),
                ("en", "How should I manage my time?"),
            ]:
                response = await client.post(
                    "/api/v1/assistant/questions",
                    json={"question": question},
                    headers={"Authorization": "Bearer learner", "Accept-Language": lang},
                )
                assert response.status_code == 200
                reply = response.json()
                assert reply["intent"] == "workload_plan"
                assert reply["sources"][0]["kind"] == "planner"
                assert response.headers["X-Portal-Answer-Source"] == "with_source"
                assert all(
                    value in reply["text"]
                    for value in ("МТ2-91", "Подготовить доклад", "13:00–13:45")
                )
