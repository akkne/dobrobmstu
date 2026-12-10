import asyncio
import json
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

from ai_call_service.domain.errors import ServiceError
from ai_call_service.domain.models import Book, Lesson, Operation, Plan, Snapshot, Teacher
from ai_call_service.domain.time_advice import TimeAdvice
from ai_call_service.infrastructure.sso import SSO_COOKIE

ScheduleIntent = Literal["nextLesson", "nextLessonTeacher", "scheduleOnDate"]
_INTENTS: dict[Operation, ScheduleIntent] = {
    Operation.NEXT_LESSON: "nextLesson",
    Operation.NEXT_LESSON_TEACHER: "nextLessonTeacher",
    Operation.SCHEDULE_ON_DATE: "scheduleOnDate",
}
_ERRORS = {
    "group_required": (409, "group_required"),
    "invalid_query": (400, "invalid_input"),
    "unauthorized": (401, "unauthorized"),
    "hidden": (404, "not_found"),
    "search_unavailable": (503, "library_unavailable"),
    "too_many_results": (503, "too_many_results"),
}
_ID = Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_.-]+$")


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class ContextQuery(Contract):
    intent: Literal[
        "groupAccess",
        "nextLesson",
        "nextLessonTeacher",
        "scheduleOnDate",
        "librarySearch",
        "timeAdvice",
    ]
    groupId: str | None = None
    query: str | None = None
    from_: AwareDatetime | None = Field(default=None, serialization_alias="from")
    to: AwareDatetime | None = None


class OwnerData(Contract):
    model_config = ConfigDict(extra="ignore", strict=True)


class LessonData(OwnerData):
    id: str = _ID
    title: str = Field(min_length=1, max_length=1024)
    startsAt: AwareDatetime
    endsAt: AwareDatetime
    room: str | None = Field(max_length=1024)
    status: Literal["scheduled"]
    revision: int = Field(ge=1)


class TeacherData(OwnerData):
    id: str = _ID
    name: str = Field(min_length=1, max_length=1024)


class BookData(Contract):
    id: str = _ID
    title: str = Field(min_length=1, max_length=350)
    authors: list[str] = Field(min_length=1, max_length=12)
    year: int | None
    isbn: str | None
    publisher: str | None
    subjects: list[str]
    sourceUrl: str
    accessType: Literal["catalog", "restricted", "open"]
    provenance: str
    retrievedAt: AwareDatetime
    version: int = Field(ge=1)
    withdrawn: Literal[False]


class Fact(Contract):
    source: Literal["scheduling", "academic_directory", "library"]
    entityType: Literal["lesson", "teacher", "book"]
    entityId: str = _ID
    entityVersion: int = Field(ge=1)
    data: dict[str, object]
    eventType: None = None
    occurredAt: None = None


class Source(Contract):
    source: Literal["scheduling", "academic_directory", "library"]
    kind: Literal["lesson", "teacher", "book"]
    id: str = _ID
    version: int = Field(ge=1)
    href: str


class Completeness(Contract):
    mode: Literal["owner", "catalog"]
    historyComplete: Literal[False]
    hasVersionGaps: Literal[False]
    observedFrom: None


class CatalogLesson(Contract):
    id: str = Field(min_length=1, max_length=128)
    title: str = Field(min_length=1, max_length=1024)
    startsAt: AwareDatetime
    endsAt: AwareDatetime
    room: str | None = Field(max_length=1024)
    teacher: str | None = Field(max_length=1024)


class CatalogSchedule(Contract):
    groupName: str | None = Field(default=None, min_length=1, max_length=128)
    groupId: str = Field(min_length=1, max_length=128)
    catalogLessons: list[CatalogLesson] = Field(max_length=100)


class ContextReply(Contract):
    groupName: str | None = Field(default=None, min_length=1, max_length=128)
    groupId: str | None = Field(default=None, min_length=1, max_length=128)
    facts: list[Fact] = Field(max_length=101)
    sources: list[Source] = Field(max_length=101)
    completeness: Completeness


_SCHEDULE_REPLY = TypeAdapter(ContextReply | CatalogSchedule)


@dataclass(frozen=True)
class ContextProjections:
    client: httpx.AsyncClient
    url: str
    secret: str = field(repr=False)
    timeout: int
    timezone: ZoneInfo

    def for_session(
        self, authorization: str | None, cookie: str | None, language: str
    ) -> "ContextSession":
        return ContextSession(self, authorization, cookie, language)

    async def ready(self) -> None:
        try:
            response = await self.client.send(
                self.client.build_request(
                    "GET", self.url + "/health/ready", headers={"Cookie": ""}, timeout=self.timeout
                )
            )
            if response.status_code == 200 and response.json() == {"status": "ready"}:
                return
        except (httpx.HTTPError, ValueError):
            pass
        raise ServiceError("context_unavailable")


@dataclass(frozen=True)
class ContextSession:
    transport: ContextProjections
    authorization: str | None = field(repr=False)
    cookie: str | None = field(repr=False)
    language: str

    async def _post(self, payload: ContextQuery) -> bytes:
        transport = self.transport
        # Always set Cookie explicitly so httpx never merges cookies from other requests.
        headers = {
            "X-Context-Key": transport.secret,
            "Accept-Language": self.language,
            "Cookie": "",
        }
        if self.authorization is not None:
            headers["Authorization"] = self.authorization
        elif self.cookie:
            headers["Cookie"] = f"{SSO_COOKIE}={self.cookie}"
        else:
            raise ServiceError("unauthorized", 401)
        try:
            async with (
                asyncio.timeout(transport.timeout),
                transport.client.stream(
                    "POST",
                    transport.url + "/internal/v1/context/query",
                    json=payload.model_dump(mode="json", by_alias=True, exclude_none=True),
                    headers=headers,
                    timeout=transport.timeout,
                ) as response,
            ):
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    body.extend(chunk)
                    if len(body) > 1_048_576:
                        raise ServiceError("context_unavailable")
                if response.status_code == 200:
                    return bytes(body)
                raw = json.loads(body)
                code = raw.get("code") if isinstance(raw, dict) else None
                known = _ERRORS.get(code) if isinstance(code, str) else None
                if known is not None and known[0] == response.status_code:
                    raise ServiceError(known[1], known[0])
        except (httpx.HTTPError, TimeoutError, ValueError):
            pass
        raise ServiceError("context_unavailable")

    async def time_advice(self, group_id: str | None) -> TimeAdvice:
        body = await self._post(ContextQuery(intent="timeAdvice", groupId=group_id))
        try:
            return TimeAdvice.model_validate_json(body)
        except ValidationError:
            raise ServiceError("context_unavailable") from None

    async def authorize(self, user_id: UUID, group_id: str, now: datetime) -> None:
        await self._query(ContextQuery(intent="groupAccess", groupId=group_id))

    async def _query(self, payload: ContextQuery) -> ContextReply:
        body = await self._post(payload)
        try:
            result = ContextReply.model_validate_json(body)
        except ValidationError:
            raise ServiceError("context_unavailable") from None
        return self._validate_reply(payload, result)

    @staticmethod
    def _validate_reply(payload: ContextQuery, result: ContextReply) -> ContextReply:
        try:
            origins = {(s.source, s.kind, s.id, s.version) for s in result.sources}
            facts = {(f.source, f.entityType, f.entityId, f.entityVersion) for f in result.facts}
            if (
                origins != facts
                or len(origins) != len(result.sources)
                or len(facts) != len(result.facts)
            ):
                raise ValueError
            if payload.intent == "groupAccess" and facts:
                raise ValueError
            if result.completeness.mode != (
                "catalog" if payload.intent == "librarySearch" else "owner"
            ):
                raise ValueError
            return result
        except (ValidationError, ValueError):
            raise ServiceError("context_unavailable") from None

    async def read(
        self, user_id: UUID, group_id: str | None, plan: Plan, now: datetime
    ) -> Snapshot:
        start = now
        end = now + timedelta(days=7)
        if plan.day is not None:
            if plan.day in {date.min, date.max}:
                raise ServiceError("data_outside_coverage")
            start = datetime.combine(plan.day, time.min, self.transport.timezone)
            end = datetime.combine(plan.day + timedelta(days=1), time.min, self.transport.timezone)
        query = ContextQuery(intent=_INTENTS[plan.operation], groupId=group_id, from_=start, to=end)
        body = await self._post(query)
        lessons: list[Lesson] = []
        teachers: list[Teacher] = []
        try:
            reply = _SCHEDULE_REPLY.validate_json(body)
            group_id = reply.groupId or group_id
            if group_id is None:
                raise ValueError
            if isinstance(reply, CatalogSchedule):
                for entry in reply.catalogLessons:
                    if not start <= entry.startsAt < end or entry.endsAt <= entry.startsAt:
                        raise ValueError
                    lessons.append(
                        Lesson(
                            entry.id,
                            group_id,
                            entry.title,
                            entry.startsAt,
                            entry.endsAt,
                            entry.room,
                            None,
                            entry.teacher,
                        )
                    )
                fact_rows: list[Fact] = []
            else:
                fact_rows = self._validate_reply(query, reply).facts
            for fact in fact_rows:
                if fact.source == "scheduling" and fact.entityType == "lesson":
                    item = LessonData.model_validate_json(json.dumps(fact.data))
                    if (
                        item.id != fact.entityId
                        or item.revision != fact.entityVersion
                        or not start <= item.startsAt < end
                        or item.endsAt <= item.startsAt
                    ):
                        raise ValueError
                    lessons.append(
                        Lesson(
                            item.id,
                            group_id,
                            item.title,
                            item.startsAt,
                            item.endsAt,
                            item.room,
                            None,
                        )
                    )
                elif (
                    fact.source == "academic_directory"
                    and fact.entityType == "teacher"
                    and plan.operation == Operation.NEXT_LESSON_TEACHER
                ):
                    teacher = TeacherData.model_validate(fact.data)
                    if teacher.id != fact.entityId:
                        raise ValueError
                    teachers.append(Teacher(teacher.id, teacher.name))
                else:
                    raise ValueError
            if len({item.id for item in lessons}) != len(lessons):
                raise ValueError
            if plan.operation != Operation.SCHEDULE_ON_DATE and len(lessons) > 1:
                raise ValueError
            if teachers and (len(teachers) != 1 or len(lessons) != 1):
                raise ValueError
            if teachers:
                lesson = lessons[0]
                lessons[0] = Lesson(
                    lesson.id,
                    lesson.group_id,
                    lesson.title,
                    lesson.starts_at,
                    lesson.ends_at,
                    lesson.room,
                    teachers[0].id,
                )
            lessons.sort(key=lambda item: (item.starts_at, item.id))
        except (ValidationError, ValueError):
            raise ServiceError("context_unavailable") from None
        return Snapshot(tuple(lessons), tuple(teachers), end.astimezone(UTC), reply.groupName)

    async def search_library(self, query: str) -> tuple[Book, ...]:
        result = await self._query(ContextQuery(intent="librarySearch", query=query))
        try:
            links = {(source.id, source.version): source.href for source in result.sources}
            books = []
            if len(result.facts) > 8:
                raise ValueError
            for fact in result.facts:
                if (fact.source, fact.entityType) != ("library", "book"):
                    raise ValueError
                item = BookData.model_validate_json(json.dumps(fact.data))
                href = urlsplit(item.sourceUrl)
                if (
                    item.id != fact.entityId
                    or item.version != fact.entityVersion
                    or links[(item.id, item.version)] != item.sourceUrl
                    or href.scheme != "https"
                    or href.netloc != "library.bmstu.ru"
                    or not href.path.startswith("/Catalog/Details/")
                    or href.query
                    or href.fragment
                    or not all(0 < len(a) <= 160 for a in item.authors)
                ):
                    raise ValueError
                books.append(
                    Book(
                        item.id,
                        item.title,
                        tuple(item.authors),
                        item.year,
                        item.isbn,
                        item.sourceUrl,
                    )
                )
            return tuple(books)
        except (KeyError, ValidationError, ValueError):
            raise ServiceError("context_unavailable") from None
