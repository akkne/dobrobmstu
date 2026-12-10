from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime
from typing import Literal
from uuid import UUID

import httpx
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, ValidationError

from ai_call_service.domain.errors import ServiceError
from ai_call_service.domain.models import Lesson, Operation, Plan, Snapshot, Teacher
from ai_call_service.infrastructure.sso import SSO_COOKIE

_INTENTS = {
    Operation.NEXT_LESSON: "nextLesson",
    Operation.NEXT_LESSON_TEACHER: "nextLessonTeacher",
    Operation.SCHEDULE_ON_DATE: "scheduleOnDate",
}
_ERRORS = {
    "invalid_input": 400,
    "unauthorized": 401,
    "not_found": 404,
    "database_unavailable": 503,
    "sso_unavailable": 503,
    "data_not_synchronized": 503,
    "data_stale": 503,
    "data_outside_coverage": 503,
    "too_many_results": 503,
}


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class LessonFact(Contract):
    id: str = Field(min_length=1, max_length=128)
    groupId: str
    title: str
    startsAt: AwareDatetime
    endsAt: AwareDatetime
    room: str | None
    teacherId: str | None


class TeacherFact(Contract):
    id: str = Field(min_length=1, max_length=128)
    displayName: str


class Facts(Contract):
    lessons: list[LessonFact] = Field(max_length=100)
    teachers: list[TeacherFact] = Field(max_length=1)


class Source(Contract):
    kind: Literal["lesson", "teacher"]
    id: str


class Completeness(Contract):
    coverageEnd: AwareDatetime


class ContextReply(Contract):
    facts: Facts
    sources: list[Source] = Field(max_length=101)
    completeness: Completeness


class ContextProjections:
    def __init__(self, client: httpx.AsyncClient, url: str, secret: str, timeout: int) -> None:
        self.client = client
        self.url = url
        self.secret = secret
        self.timeout = timeout
        self._sessions: ContextVar[tuple[str | None, str | None] | None] = ContextVar(
            "context_session", default=None
        )

    @contextmanager
    def session(self, authorization: str | None, cookie: str | None) -> Iterator[None]:
        token = self._sessions.set((authorization, cookie))
        try:
            yield
        finally:
            self._sessions.reset(token)

    async def _post(self, path: str, payload: dict[str, str], expected: int) -> httpx.Response:
        session = self._sessions.get()
        headers = {"X-AI-Context-Token": self.secret}
        if session is not None and (authorization := session[0]) is not None:
            headers["Authorization"] = authorization
        elif session is not None and (cookie := session[1]):
            headers["Cookie"] = f"{SSO_COOKIE}={cookie}"
        else:
            raise ServiceError("unauthorized", 401)
        try:
            response = await self.client.post(
                self.url + "/internal/v1/context/" + path,
                json=payload,
                headers=headers,
                timeout=self.timeout,
            )
            if response.status_code == expected:
                return response
            raw = response.json()
            code = raw.get("code") if isinstance(raw, dict) else None
            if isinstance(code, str) and _ERRORS.get(code) == response.status_code:
                raise ServiceError(code, response.status_code)
        except (httpx.HTTPError, ValueError):
            pass
        raise ServiceError("context_unavailable")

    async def authorize(self, user_id: UUID, group_id: str, now: datetime) -> None:
        await self._post("authorize", {"groupId": group_id}, 204)

    async def read(self, user_id: UUID, group_id: str, plan: Plan, now: datetime) -> Snapshot:
        payload = {"groupId": group_id, "intent": _INTENTS[plan.operation]}
        if plan.day is not None:
            payload["day"] = plan.day.isoformat()
        response = await self._post("query", payload, 200)
        try:
            result = ContextReply.model_validate_json(response.content)
        except ValidationError:
            raise ServiceError("context_unavailable") from None
        lessons, teachers = result.facts.lessons, result.facts.teachers
        origins = {(source.kind, source.id) for source in result.sources}
        valid = {("lesson", item.id) for item in lessons} | {
            ("teacher", item.id) for item in teachers
        }
        invalid_lesson = any(
            item.groupId != group_id
            or item.startsAt >= item.endsAt
            or item.startsAt >= result.completeness.coverageEnd
            for item in lessons
        )
        if origins != valid or len(valid) != len(lessons) + len(teachers) or invalid_lesson:
            raise ServiceError("context_unavailable")
        if teachers and (
            plan.operation != Operation.NEXT_LESSON_TEACHER
            or teachers[0].id not in {item.teacherId for item in lessons}
        ):
            raise ServiceError("context_unavailable")
        if plan.operation != Operation.SCHEDULE_ON_DATE and len(lessons) > 1:
            raise ServiceError("context_unavailable")
        return Snapshot(
            tuple(
                Lesson(
                    item.id,
                    item.groupId,
                    item.title,
                    item.startsAt,
                    item.endsAt,
                    item.room,
                    item.teacherId,
                )
                for item in lessons
            ),
            tuple(Teacher(item.id, item.displayName) for item in teachers),
            result.completeness.coverageEnd,
        )

    async def ready(self) -> None:
        try:
            response = await self.client.get(self.url + "/health/ready", timeout=self.timeout)
            if response.status_code == 200 and response.json() == {"status": "ready"}:
                return
        except (httpx.HTTPError, ValueError):
            pass
        raise ServiceError("context_unavailable")
