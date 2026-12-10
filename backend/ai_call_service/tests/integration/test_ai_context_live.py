import os
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import httpx
import pytest

from ai_call_service.domain.errors import ServiceError
from ai_call_service.domain.models import Operation, Plan
from ai_call_service.http.app import build_app
from ai_call_service.infrastructure.ai_context import ContextProjections
from ai_call_service.infrastructure.models import GroupGrant, LessonRow, ProjectionState, TeacherRow
from ai_call_service.infrastructure.sso import SsoSessions

REQUIRED = (
    "AI_CONTEXT_TEST_URL",
    "AI_CONTEXT_SERVICE_TOKEN",
    "AI_CONTEXT_TEST_SSO_URL",
    "AI_CONTEXT_TEST_EMAIL",
    "AI_CONTEXT_TEST_PASSWORD",
)
pytestmark = pytest.mark.skipif(
    not all(os.getenv(name) for name in REQUIRED),
    reason="Set the isolated AI Context and SSO test settings",
)


class TeacherPlan:
    async def check(self):
        return None

    async def available(self):
        return None

    async def plan(self, question, now, language):
        return Plan(Operation.NEXT_LESSON_TEACHER)


async def test_ai_call_uses_context_and_rejects_revoked_or_stale_facts(db, settings):
    now = datetime.now(UTC)
    group, lesson, teacher = (uuid4().hex for _ in range(3))
    async with httpx.AsyncClient() as client:
        sso_url = os.environ["AI_CONTEXT_TEST_SSO_URL"]
        login = await client.post(
            sso_url + "/api/v1/session",
            json={
                "login": os.environ["AI_CONTEXT_TEST_EMAIL"],
                "password": os.environ["AI_CONTEXT_TEST_PASSWORD"],
            },
        )
        login.raise_for_status()
        session = login.json()
        user = UUID(session["user"]["id"])
        authorization = "Bearer " + session["accessToken"]
        async with db.begin() as data:
            data.add_all(
                [
                    ProjectionState(source="access", scope=str(user), synced_at=now),
                    ProjectionState(
                        source="lessons",
                        scope=group,
                        synced_at=now,
                        coverage_start=now - timedelta(days=1),
                        coverage_end=now + timedelta(days=3),
                    ),
                    ProjectionState(source="teachers", scope=group, synced_at=now),
                    GroupGrant(user_id=user, group_id=group),
                    TeacherRow(id=teacher, display_name="Ada Context"),
                    LessonRow(
                        id=lesson,
                        group_id=group,
                        subject_id="math",
                        title="Discrete mathematics",
                        starts_at=now + timedelta(minutes=10),
                        ends_at=now + timedelta(hours=1),
                        teacher_id=teacher,
                        room="Q1",
                        status="scheduled",
                    ),
                ]
            )

        context = ContextProjections(
            client, os.environ["AI_CONTEXT_TEST_URL"], os.environ["AI_CONTEXT_SERVICE_TOKEN"], 5
        )
        await context.ready()
        missing_identity = await client.post(
            os.environ["AI_CONTEXT_TEST_URL"] + "/internal/v1/context/authorize",
            headers={"Authorization": authorization},
            json={"groupId": group},
        )
        assert missing_identity.status_code == 401

        with context.session(None, session["accessToken"]):
            await context.authorize(user, group, now)
            result = await context.read(user, group, Plan(Operation.NEXT_LESSON_TEACHER), now)
            assert result.lessons[0].id == lesson
            assert result.teachers[0].id == teacher

        app = build_app(
            settings,
            SsoSessions(client, sso_url),
            context,
            TeacherPlan(),
            lambda: now,
            context_session=context.session,
        )
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://ai-call"
        ) as ai:

            async def ask(group_id: str):
                return await ai.post(
                    "/api/v1/assistant/questions",
                    headers={"Authorization": authorization, "Accept-Language": "en"},
                    json={"question": "Who teaches the next class?", "groupId": group_id},
                )

            response = await ask(group)
            assert response.status_code == 200, response.text
            answer = response.json()
            assert "Ada Context" in answer["text"]
            assert [(item["kind"], item["id"]) for item in answer["sources"]] == [
                ("lesson", lesson),
                ("teacher", teacher),
            ]
            assert answer["action"] is None
            assert (await ask("another-group")).status_code == 404

            async with db.begin() as data:
                row = await data.get(ProjectionState, ("lessons", group))
                row.synced_at = now - timedelta(hours=2)
            stale = await ask(group)
            assert stale.status_code == 503 and stale.json()["code"] == "data_stale"

            async with db.begin() as data:
                row = await data.get(ProjectionState, ("lessons", group))
                row.synced_at = now
                stored = await data.get(LessonRow, lesson)
                stored.status = "cancelled"
            empty = await ask(group)
            assert empty.status_code == 200
            assert empty.json()["sources"] == [] and "No classes" in empty.json()["text"]

            async with db.begin() as data:
                await data.delete(await data.get(ProjectionState, ("lessons", group)))
            missing = await ask(group)
            assert missing.status_code == 503 and missing.json()["code"] == "data_not_synchronized"

        logout = await client.delete(
            sso_url + "/api/v1/session", headers={"Authorization": authorization}
        )
        assert logout.status_code == 204
        with (
            context.session(authorization, None),
            pytest.raises(ServiceError, match="unauthorized"),
        ):
            await context.authorize(user, group, now)
