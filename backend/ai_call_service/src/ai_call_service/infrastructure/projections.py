from datetime import date, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from ai_call_service.domain.errors import ServiceError
from ai_call_service.domain.models import Lesson, Operation, Plan, Snapshot, Teacher
from ai_call_service.infrastructure.models import GroupGrant, LessonRow, ProjectionState, TeacherRow


class PostgresProjections:
    def __init__(
        self, sessions: async_sessionmaker[AsyncSession], timezone: ZoneInfo, freshness_seconds: int
    ) -> None:
        self.sessions = sessions
        self.timezone = timezone
        self.freshness = timedelta(seconds=freshness_seconds)

    async def state(
        self, session: AsyncSession, source: str, scope: str, now: datetime
    ) -> ProjectionState:
        state = await session.get(ProjectionState, (source, scope))
        if state is None:
            raise ServiceError("data_not_synchronized")
        if state.synced_at > now or now - state.synced_at > self.freshness:
            raise ServiceError("data_stale")
        return state

    async def check_access(
        self, session: AsyncSession, user_id: UUID, group_id: str, now: datetime
    ) -> None:
        await self.state(session, "access", str(user_id), now)
        if await session.get(GroupGrant, (user_id, group_id)) is None:
            raise ServiceError("not_found", 404)

    async def authorize(self, user_id: UUID, group_id: str, now: datetime) -> None:
        async with self.sessions.begin() as session:
            await self.check_access(session, user_id, group_id, now)

    async def read(self, user_id: UUID, group_id: str, plan: Plan, now: datetime) -> Snapshot:
        # REPEATABLE READ keeps grants, completeness markers and rows in one snapshot.
        async with self.sessions.begin() as session:
            await self.check_access(session, user_id, group_id, now)
            state = await self.state(session, "lessons", group_id, now)
            if state.coverage_start is None or state.coverage_end is None:
                raise ServiceError("data_not_synchronized")
            end = state.coverage_end
            start = now
            if plan.operation == Operation.SCHEDULE_ON_DATE and plan.day is not None:
                if plan.day == date.max:
                    raise ServiceError("data_outside_coverage")
                start = datetime.combine(plan.day, time.min, self.timezone)
                end = datetime.combine(plan.day + timedelta(days=1), time.min, self.timezone)
            if (
                start < state.coverage_start
                or start >= state.coverage_end
                or end > state.coverage_end
            ):
                raise ServiceError("data_outside_coverage")
            query = (
                select(LessonRow)
                .where(
                    LessonRow.group_id == group_id,
                    LessonRow.status == "scheduled",
                    LessonRow.starts_at >= start,
                    LessonRow.starts_at < end,
                )
                .order_by(LessonRow.starts_at, LessonRow.id)
            )
            if plan.operation != Operation.SCHEDULE_ON_DATE:
                query = query.limit(1)
            else:
                query = query.limit(101)
            rows = (await session.scalars(query)).all()
            if len(rows) > 100:
                raise ServiceError("too_many_results")
            lessons = tuple(
                Lesson(r.id, r.group_id, r.title, r.starts_at, r.ends_at, r.room, r.teacher_id)
                for r in rows
            )
            teachers: tuple[Teacher, ...] = ()
            teacher_ids = {r.teacher_id for r in rows if r.teacher_id}
            if plan.operation == Operation.NEXT_LESSON_TEACHER and teacher_ids:
                await self.state(session, "teachers", group_id, now)
                teacher_rows = (
                    await session.scalars(select(TeacherRow).where(TeacherRow.id.in_(teacher_ids)))
                ).all()
                if {r.id for r in teacher_rows} != teacher_ids:
                    raise ServiceError("data_not_synchronized")
                teachers = tuple(Teacher(r.id, r.display_name) for r in teacher_rows)
            return Snapshot(lessons, teachers, end)

    async def ready(self) -> None:
        async with self.sessions() as session:
            await session.execute(select(ProjectionState).limit(1))
            await session.execute(select(GroupGrant).limit(1))
            await session.execute(select(LessonRow).limit(1))
            await session.execute(select(TeacherRow).limit(1))
