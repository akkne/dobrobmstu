from collections.abc import AsyncIterator
from datetime import datetime
from typing import Annotated, Literal
from urllib.parse import quote
from uuid import UUID

import aiohttp
from pydantic import AwareDatetime, BaseModel, Field, TypeAdapter, ValidationError

Language = Literal["ru", "en"]
GroupId = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{1,128}$")]
ScheduleGroupId = Annotated[str, Field(pattern=r"^[A-Za-z0-9_.-]{1,128}$")]
PreferenceAction = Literal["language", "group", "continue"]
TELEGRAM_PATH = "/internal/v1/telegram"


class PortalError(Exception):
    def __init__(self, status: int, code: str = "unavailable") -> None:
        super().__init__(code)
        self.status = status
        self.code = code


class Identity(BaseModel):
    id: UUID
    role: Literal["student", "teacher", "admin", "lead"]
    chatId: int = Field(gt=0)
    linkId: UUID
    language: Language
    setupStep: Literal["language", "group"] | None = None
    scheduleGroupId: ScheduleGroupId | None = None
    accessToken: str = Field(pattern=r"^[A-Za-z0-9_-]{1,1024}$")

    @property
    def headers(self) -> dict[str, str]:
        return {"Authorization": f"Telegram {self.accessToken}"}


class GroupContext(BaseModel):
    userId: UUID
    groups: list[GroupId]


class ScheduleGroup(BaseModel):
    id: ScheduleGroupId
    name: str


class Lesson(BaseModel):
    id: GroupId
    title: str
    startsAt: AwareDatetime
    endsAt: AwareDatetime
    room: str | None


class Schedule(BaseModel):
    items: list[Lesson]


class Answer(BaseModel):
    text: str = Field(min_length=1)


class PasswordReset(BaseModel):
    token: str = Field(pattern=r"^[a-f0-9]{64}$", repr=False)


class Portal:
    def __init__(
        self,
        session: aiohttp.ClientSession,
        sso: str,
        planner: str,
        ai: str,
        key: str,
        directory: str,
        scheduling: str,
    ) -> None:
        self.session = session
        self.sso = sso + TELEGRAM_PATH
        self.planner = planner + TELEGRAM_PATH
        self.ai = ai + TELEGRAM_PATH
        self.directory = directory + TELEGRAM_PATH
        self.scheduling = scheduling + TELEGRAM_PATH
        self.service_headers = {"Authorization": f"Bearer {key}"}

    async def request[T](
        self,
        method: str,
        url: str,
        output: TypeAdapter[T],
        headers: dict[str, str],
        *,
        params: dict[str, str] | None = None,
        body: dict[str, object] | None = None,
        timeout: int = 15,
    ) -> T:
        try:
            async with self.session.request(
                method,
                url,
                params=params,
                json=body,
                headers=headers,
                allow_redirects=False,
                timeout=aiohttp.ClientTimeout(total=timeout),
            ) as response:
                if response.status == 204:
                    return output.validate_python(None)
                if response.status == 200:
                    return output.validate_json(await response.read())
                if response.status == 429:
                    raise PortalError(429, "busy")
                if response.status in {400, 401, 403, 404}:
                    raise PortalError(response.status, "denied")
                raise PortalError(503)
        except (aiohttp.ClientError, TimeoutError, ValidationError) as error:
            raise PortalError(503) from error

    async def redeem(self, token: str, chat_id: int, language: Language) -> bool:
        try:
            await self.request(
                "POST",
                self.sso + "/redeem",
                TypeAdapter(type(None)),
                self.service_headers,
                body={"token": token, "chatId": chat_id, "language": language},
            )
            return True
        except PortalError as error:
            if error.status == 404:
                return False
            raise

    async def resolve(self, destination: int | UUID) -> Identity | None:
        field = "chatId" if isinstance(destination, int) else "userId"
        try:
            identity = await self.request(
                "GET",
                self.sso + "/resolve",
                TypeAdapter(Identity),
                self.service_headers,
                params={field: str(destination)},
            )
        except PortalError as error:
            if error.status == 404:
                return None
            raise
        if destination not in {identity.chatId, identity.id}:
            raise PortalError(503)
        return identity

    async def issue_password_reset(self, chat_id: int) -> PasswordReset | None:
        try:
            return await self.request(
                "POST",
                self.sso + "/password-reset",
                TypeAdapter(PasswordReset),
                self.service_headers,
                body={"chatId": chat_id},
            )
        except PortalError as error:
            if error.status == 404:
                return None
            raise

    async def preference(
        self, identity: Identity, action: PreferenceAction, value: str
    ) -> Identity:
        updated = await self.request(
            "PUT",
            self.sso + "/preferences",
            TypeAdapter(Identity),
            self.service_headers,
            body={
                "chatId": identity.chatId,
                "linkId": str(identity.linkId),
                "action": action,
                "value": value,
            },
        )
        if updated.linkId != identity.linkId or updated.id != identity.id:
            raise PortalError(503)
        return updated

    async def schedule_groups(self, identity: Identity, query: str) -> list[ScheduleGroup]:
        return await self.request(
            "GET",
            self.directory + "/schedule-groups",
            TypeAdapter(list[ScheduleGroup]),
            identity.headers,
            params={"query": query},
        )

    async def recipients(self) -> AsyncIterator[UUID]:
        params: dict[str, str] = {}
        while True:
            page = await self.request(
                "GET",
                self.sso + "/recipients",
                TypeAdapter(list[UUID]),
                self.service_headers,
                params=params,
            )
            for recipient in page:
                yield recipient
            if len(page) < 100:
                return
            after = str(page[-1])
            if after == params.get("after"):
                raise PortalError(503)
            params = {"after": after}

    async def groups(self, identity: Identity) -> list[str]:
        context = await self.request(
            "GET", self.planner + "/groups", TypeAdapter(GroupContext), identity.headers
        )
        if context.userId != identity.id:
            raise PortalError(503)
        return context.groups

    async def lessons(
        self, identity: Identity, group: str, start: datetime, end: datetime
    ) -> list[Lesson]:
        try:
            group = TypeAdapter(GroupId).validate_python(group)
        except ValidationError as error:
            raise PortalError(404, "denied") from error
        schedule = await self.request(
            "GET",
            self.planner + f"/groups/{group}/schedule",
            TypeAdapter(Schedule),
            identity.headers,
            params={"from": start.isoformat(), "to": end.isoformat()},
        )
        return sorted(
            (item for item in schedule.items if start <= item.startsAt < end),
            key=lambda item: (item.startsAt, item.id),
        )

    async def group_timetable(
        self, identity: Identity, group: str, start: datetime, end: datetime
    ) -> list[Lesson]:
        schedule = await self.request(
            "GET",
            f"{self.scheduling}/schedule-groups/{quote(group, safe='')}/schedule",
            TypeAdapter(Schedule),
            identity.headers,
            params={"from": start.isoformat(), "to": end.isoformat()},
        )
        return [lesson for lesson in schedule.items if start <= lesson.startsAt < end]

    async def can_read_change(self, identity: Identity, lesson: str, revision: int) -> bool:
        try:
            lesson = TypeAdapter(GroupId).validate_python(lesson)
        except ValidationError as error:
            raise PortalError(404, "denied") from error
        return await self.request(
            "GET",
            self.planner + f"/lessons/{lesson}/changes/{revision}",
            TypeAdapter(bool),
            identity.headers,
        )

    async def ask(self, identity: Identity, group: str, question: str, language: Language) -> str:
        answer = await self.request(
            "POST",
            self.ai + "/questions",
            TypeAdapter(Answer),
            {**identity.headers, "Accept-Language": language},
            body={"groupId": group, "question": question},
            timeout=330,
        )
        return answer.text
