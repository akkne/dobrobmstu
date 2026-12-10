from datetime import date, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
from pydantic import AwareDatetime, BaseModel, ValidationError

from ai_call_service.domain.errors import ServiceError
from ai_call_service.domain.models import Lesson, Operation, Plan, Snapshot


class GroupContext(BaseModel):
    userId: UUID
    groups: list[str]


class ScheduledLesson(BaseModel):
    id: str
    title: str
    startsAt: AwareDatetime
    endsAt: AwareDatetime
    room: str | None


class Schedule(BaseModel):
    items: list[ScheduledLesson]


class TelegramPlanner:
    def __init__(
        self, client: httpx.AsyncClient, origin: str, timezone: ZoneInfo, authorization: str
    ) -> None:
        self.client = client
        self.origin = origin + "/internal/v1/telegram"
        self.timezone = timezone
        self.authorization = authorization
        self.context: GroupContext | None = None

    async def get(self, path: str, params: dict[str, str] | None = None) -> httpx.Response:
        try:
            response = await self.client.get(
                self.origin + path,
                params=params,
                headers={"Authorization": self.authorization},
                timeout=15,
            )
            if response.status_code == 401:
                raise ServiceError("unauthorized", 401)
            if response.status_code in {403, 404}:
                raise ServiceError("not_found", 404)
            response.raise_for_status()
            return response
        except httpx.HTTPError as error:
            raise ServiceError("planner_unavailable") from error

    async def identify(self) -> UUID:
        response = await self.get("/groups")
        try:
            self.context = GroupContext.model_validate_json(response.content)
        except ValidationError as error:
            raise ServiceError("planner_unavailable") from error
        return self.context.userId

    async def authorize(self, user_id: UUID, group_id: str, now: datetime) -> None:
        if (
            self.context is None
            or self.context.userId != user_id
            or self.context.groups != [group_id]
        ):
            raise ServiceError("not_found", 404)

    async def read(self, user_id: UUID, group_id: str, plan: Plan, now: datetime) -> Snapshot:
        await self.authorize(user_id, group_id, now)
        if plan.operation == Operation.SCHEDULE_ON_DATE and plan.day is not None:
            if plan.day == date.max:
                raise ServiceError("data_outside_coverage")
            start = datetime.combine(plan.day, time.min, self.timezone)
            end = datetime.combine(plan.day + timedelta(days=1), time.min, self.timezone)
        else:
            start, end = now, now + timedelta(days=14)
        # IDs allowed by Scheduling contain only ASCII letters, numbers, underscores and hyphens.
        response = await self.get(
            f"/groups/{group_id}/schedule", {"from": start.isoformat(), "to": end.isoformat()}
        )
        try:
            schedule = Schedule.model_validate_json(response.content)
        except ValidationError as error:
            raise ServiceError("planner_unavailable") from error
        rows = sorted(
            (row for row in schedule.items if start <= row.startsAt < end),
            key=lambda row: (row.startsAt, row.id),
        )
        if plan.operation != Operation.SCHEDULE_ON_DATE:
            rows = rows[:1]
        if len(rows) > 100:
            raise ServiceError("too_many_results")
        return Snapshot(
            tuple(
                Lesson(row.id, group_id, row.title, row.startsAt, row.endsAt, row.room, None)
                for row in rows
            ),
            (),
            end,
        )
