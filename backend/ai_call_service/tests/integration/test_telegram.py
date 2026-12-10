from datetime import timedelta

import httpx
import pytest
from conftest import NOW

from ai_call_service.domain.models import Operation, Plan
from ai_call_service.http.app import build_app
from ai_call_service.infrastructure.sso import SsoSessions
from integration.conftest import USER


@pytest.mark.parametrize(
    ("token", "groups", "language", "status", "text"),
    [
        ("Bearer web", ["g1"], "en", 401, "Sign in."),
        ("Telegram token", ["different"], "ru", 404, "Группа не найдена"),
        ("Telegram token", ["g1", "g2"], "en", 404, "Group not found"),
        ("Telegram token", ["g1"], "ru", 200, "аудитория не указана"),
        ("Telegram token", ["g1"], "en", 200, "room not specified"),
    ],
)
async def test_telegram_requires_current_group_and_reads_planner(
    settings, token, groups, language, status, text
):
    calls = []

    class Model:
        async def check(self):
            calls.append("model check")

        async def plan(self, question, now, language):
            calls.append("model plan")
            return Plan(Operation.NEXT_LESSON)

    def upstream(request):
        assert request.url.host == "planner"
        assert request.headers["Authorization"] == "Telegram token"
        if request.url.path == "/internal/v1/telegram/groups":
            calls.append("groups")
            return httpx.Response(200, json={"userId": str(USER), "groups": groups})
        assert request.url.path == "/internal/v1/telegram/groups/g1/schedule"
        calls.append("schedule")
        return httpx.Response(
            200,
            json={
                "items": [
                    {
                        "id": "l1",
                        "title": "Physics",
                        "startsAt": (NOW + timedelta(hours=1)).isoformat(),
                        "endsAt": (NOW + timedelta(hours=2)).isoformat(),
                        "room": None,
                    }
                ]
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as remote:
        app = build_app(
            settings,
            SsoSessions(remote, settings.sso_url),
            None,
            Model(),
            lambda: NOW,
            planner_client=remote,
        )
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://assistant"
        ) as client:
            response = await client.post(
                "/internal/v1/telegram/questions",
                json={"groupId": "g1", "question": "Next class?"},
                headers={"Authorization": token, "Accept-Language": language},
            )
    assert response.status_code == status
    if status == 200:
        assert text in response.json()["text"]
        assert response.json()["sources"][0]["id"] == "l1"
        assert calls == ["groups", "model check", "model plan", "schedule"]
    else:
        assert text in response.json()["message"]
        assert calls == ([] if status == 401 else ["groups"])
