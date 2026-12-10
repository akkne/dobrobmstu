import json
from uuid import uuid4

import httpx
import pytest
from conftest import NOW

from ai_call_service.http.app import build_app
from ai_call_service.infrastructure.ollama import OllamaPlanner
from ai_call_service.infrastructure.sso import SsoSessions
from integration.conftest import USER


@pytest.fixture
def upstream():
    requests = []
    fail_model = [False]

    def handle(request):
        requests.append(request)
        if request.url.host == "sso":
            if request.headers.get("Authorization") != "Bearer valid":
                return httpx.Response(401)
            return httpx.Response(200, json={"id": str(USER), "role": "student", "disabled": False})
        if fail_model[0]:
            return httpx.Response(503)
        assert "Authorization" not in request.headers and "Cookie" not in request.headers
        if request.url.path == "/api/show":
            return httpx.Response(
                200,
                json={
                    "model_info": {"general.parameter_count": 4_000_000_000},
                    "capabilities": ["completion", "tools"],
                },
            )
        payload = json.loads(request.content)
        assert "user_id" not in str(payload) and str(USER) not in str(payload)
        assert '"valid"' not in json.dumps(payload)
        question = payload["messages"][-1]["content"]
        operation = {
            "Кто ведёт мою следующую пару?": "next_lesson_teacher",
            "Who teaches my next class?": "next_lesson_teacher",
            "Next?": "next_lesson_teacher",
            "Как планировщик распределяет задачи по свободному времени?": "feature_help",
            "Распредели мою учебную нагрузку на эту неделю.": "workload_plan",
            "Add a personal event to my calendar.": "create_event",
            "Как распределять задачи с помощью планировщика?": "feature_help",
            "Какая у меня оценка по физике?": "unsupported",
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

    return handle, requests, fail_model


@pytest.fixture
async def client(settings, projections, upstream):
    async with httpx.AsyncClient(transport=httpx.MockTransport(upstream[0])) as remote:
        app = build_app(
            settings,
            SsoSessions(remote, settings.sso_url),
            projections,
            OllamaPlanner(remote, settings),
            lambda: NOW,
        )
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://service"
        ) as client:
            yield client


@pytest.mark.parametrize("language,expected", [("ru", "Преподаватель"), ("en", "Teacher")])
async def test_api_answer_sources_null_action_and_no_store(client, seeded, language, expected):
    response = await client.post(
        "/api/v1/assistant/questions",
        headers={"Authorization": "Bearer valid", "Accept-Language": language},
        json={"question": "Who teaches my next class?", "groupId": "g1"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert expected in body["text"] and "Ada" in body["text"]
    assert body["action"] is None
    assert [(s["kind"], s["id"]) for s in body["sources"]] == [
        ("lesson", "next"),
        ("teacher", "t1"),
    ]
    assert response.headers["Cache-Control"] == "no-store"


@pytest.mark.parametrize(
    ("question", "language", "expected_intent", "expected_text"),
    [
        (
            "Распредели мою учебную нагрузку на эту неделю.",
            "ru",
            "workload_plan",
            "черновик распределения задач",
        ),
        ("Add a personal event to my calendar.", "en", "create_event", "personal calendar event"),
        (
            "Как распределять задачи с помощью планировщика?",
            "ru",
            "feature_help",
            "свободным окнам",
        ),
    ],
)
async def test_personal_planning_intents_are_available_without_group(
    client, question, language, expected_intent, expected_text
):
    response = await client.post(
        "/api/v1/assistant/questions",
        headers={"Authorization": "Bearer valid", "Accept-Language": language},
        json={"question": question},
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert expected_text in body["text"]
    assert body["intent"] == expected_intent
    assert body["sources"] == [] and body["action"] is None


async def test_unrelated_question_returns_bounded_scope_instead_of_domain_answer(client):
    response = await client.post(
        "/api/v1/assistant/questions",
        headers={"Authorization": "Bearer valid", "Accept-Language": "ru"},
        json={"question": "Какая у меня оценка по физике?"},
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert "распределением учебной нагрузки" in body["text"]
    assert body["intent"] is None and body["sources"] == [] and body["action"] is None


async def test_revoked_session_is_checked_on_every_request(client, seeded, upstream):
    for token, status in [("valid", 200), ("revoked", 401)]:
        response = await client.post(
            "/api/v1/assistant/questions",
            headers={"Authorization": f"Bearer {token}"},
            json={"question": "Next?", "groupId": "g1"},
        )
        assert response.status_code == status
    assert len([r for r in upstream[1] if r.url.host == "sso"]) == 2


async def test_spoofed_identity_fields_rejected(client, seeded):
    response = await client.post(
        "/api/v1/assistant/questions",
        headers={"Authorization": "Bearer valid", "Accept-Language": "en"},
        json={"question": "Next?", "groupId": "g1", "userId": str(uuid4()), "role": "admin"},
    )
    assert response.status_code == 400
    assert response.json()["message"] == "Invalid request."
    assert "userId" not in response.text


async def test_private_group_does_not_reach_model(client, seeded, upstream):
    response = await client.post(
        "/api/v1/assistant/questions",
        headers={"Authorization": "Bearer valid"},
        json={"question": "Next?", "groupId": "other"},
    )
    assert response.status_code == 404
    assert all(r.url.host == "sso" for r in upstream[1])


async def test_no_runtime_seed_data(client, upstream):
    response = await client.post(
        "/api/v1/assistant/questions",
        headers={"Authorization": "Bearer valid", "Accept-Language": "en"},
        json={"question": "Next?", "groupId": "g1"},
    )
    assert response.status_code == 503
    assert response.json()["code"] == "data_not_synchronized"
    assert all(r.url.host == "sso" for r in upstream[1])


async def test_oversized_chunked_body_rejected_before_upstreams(client, upstream):
    async def content():
        yield b'{"question":"'
        yield b"x" * 17000
        yield b'"}'

    response = await client.post(
        "/api/v1/assistant/questions",
        content=content(),
        headers={"Content-Type": "application/json", "Accept-Language": "en"},
    )
    assert response.status_code == 413
    assert response.json()["code"] == "invalid_input"
    assert not upstream[1]


async def test_readiness_detects_model_outage_after_success(client, upstream):
    assert (await client.get("/health/ready")).status_code == 200
    upstream[2][0] = True
    response = await client.get("/health/ready")
    assert response.status_code == 503
    assert response.json()["code"] == "model_unavailable"


async def test_readiness_maps_real_database_connection_failure(settings, upstream):
    import socket

    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

    from ai_call_service.infrastructure.projections import PostgresProjections

    with socket.socket() as offline:
        offline.bind(("127.0.0.1", 0))
        port = offline.getsockname()[1]
        engine = create_async_engine(f"postgresql+asyncpg://test@127.0.0.1:{port}/ai_call_test")
        try:
            async with httpx.AsyncClient(transport=httpx.MockTransport(upstream[0])) as remote:
                app = build_app(
                    settings,
                    SsoSessions(remote, settings.sso_url),
                    PostgresProjections(async_sessionmaker(engine), settings.timezone, 900),
                    OllamaPlanner(remote, settings),
                    lambda: NOW,
                )
                async with httpx.AsyncClient(
                    transport=httpx.ASGITransport(app=app), base_url="http://service"
                ) as client:
                    response = await client.get("/health/ready")
                    assert response.status_code == 503
                    assert response.json()["code"] == "database_unavailable"
        finally:
            await engine.dispose()
