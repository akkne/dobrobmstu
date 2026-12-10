from datetime import date, timedelta
from uuid import uuid4

import pytest
from conftest import NOW
from sqlalchemy import delete

from ai_call_service.domain.errors import ServiceError
from ai_call_service.domain.models import Operation, Plan
from ai_call_service.infrastructure.models import GroupGrant, LessonRow, ProjectionState, TeacherRow
from integration.conftest import USER


async def test_next_uses_server_time_and_filters_group_and_cancelled(seeded, projections):
    result = await projections.read(USER, "g1", Plan(Operation.NEXT_LESSON), NOW)
    assert [r.id for r in result.lessons] == ["next"]
    assert not result.teachers
    assert result.coverage_end == NOW + timedelta(days=7)


async def test_teacher_join_uses_stable_id_and_scoped_access(seeded, projections):
    result = await projections.read(USER, "g1", Plan(Operation.NEXT_LESSON_TEACHER), NOW)
    assert [(r.id, r.display_name) for r in result.teachers] == [("t1", "Ada")]
    with pytest.raises(ServiceError, match="not_found"):
        await projections.read(USER, "other", Plan(Operation.NEXT_LESSON_TEACHER), NOW)


async def test_unsynchronized_access_differs_from_denied_access(seeded, projections):
    with pytest.raises(ServiceError, match="data_not_synchronized"):
        await projections.authorize(uuid4(), "g1", NOW)
    with pytest.raises(ServiceError, match="not_found"):
        await projections.authorize(USER, "other", NOW)


async def test_grant_rechecked_after_planning(seeded, projections):
    await projections.authorize(USER, "g1", NOW)
    async with seeded.begin() as session:
        await session.execute(delete(GroupGrant).where(GroupGrant.user_id == USER))
    with pytest.raises(ServiceError, match="not_found"):
        await projections.read(USER, "g1", Plan(Operation.NEXT_LESSON), NOW)


@pytest.mark.parametrize("source", ["access", "lessons", "teachers"])
async def test_stale_source_never_becomes_empty_success(seeded, projections, source):
    async with seeded.begin() as session:
        state = await session.get(
            ProjectionState, (source, str(USER) if source == "access" else "g1")
        )
        state.synced_at = NOW - timedelta(seconds=901)
    with pytest.raises(ServiceError, match="data_stale"):
        await projections.read(USER, "g1", Plan(Operation.NEXT_LESSON_TEACHER), NOW)


async def test_synchronized_empty_differs_from_missing_coverage(seeded, projections):
    plan = Plan(Operation.SCHEDULE_ON_DATE, date(2026, 12, 10))
    result = await projections.read(USER, "g1", plan, NOW)
    assert result.lessons == ()
    async with seeded.begin() as session:
        await session.execute(delete(ProjectionState).where(ProjectionState.source == "lessons"))
    with pytest.raises(ServiceError, match="data_not_synchronized"):
        await projections.read(USER, "g1", plan, NOW)


@pytest.mark.parametrize("day", [date(2027, 1, 1), date.max])
async def test_interval_must_be_fully_covered(seeded, projections, day):
    with pytest.raises(ServiceError, match="data_outside_coverage"):
        await projections.read(USER, "g1", Plan(Operation.SCHEDULE_ON_DATE, day), NOW)


async def test_missing_teacher_is_incomplete_not_invented(seeded, projections):
    async with seeded.begin() as session:
        await session.execute(delete(TeacherRow))
    with pytest.raises(ServiceError, match="data_not_synchronized"):
        await projections.read(USER, "g1", Plan(Operation.NEXT_LESSON_TEACHER), NOW)


async def test_day_boundaries_use_university_timezone(seeded, projections):
    async with seeded.begin() as session:
        session.add(
            LessonRow(
                id="midnight",
                group_id="g1",
                subject_id="s1",
                title="Night",
                teacher_id=None,
                starts_at=NOW.replace(hour=0) + timedelta(days=1),
                ends_at=NOW.replace(hour=1) + timedelta(days=1),
                room="1",
                status="scheduled",
            )
        )
    today = await projections.read(USER, "g1", Plan(Operation.SCHEDULE_ON_DATE, NOW.date()), NOW)
    tomorrow = await projections.read(
        USER, "g1", Plan(Operation.SCHEDULE_ON_DATE, NOW.date() + timedelta(days=1)), NOW
    )
    assert "midnight" not in [r.id for r in today.lessons]
    assert [r.id for r in tomorrow.lessons] == ["midnight"]


async def test_future_sync_marker_rejected(seeded, projections):
    async with seeded.begin() as session:
        state = await session.get(ProjectionState, ("lessons", "g1"))
        state.synced_at = NOW + timedelta(seconds=1)
    with pytest.raises(ServiceError, match="data_stale"):
        await projections.read(USER, "g1", Plan(Operation.NEXT_LESSON), NOW)


async def test_concurrent_revoke_is_consistent_with_read_snapshot(seeded, settings):
    from ai_call_service.infrastructure.projections import PostgresProjections

    class RevokeAfterSnapshot(PostgresProjections):
        async def check_access(self, session, user_id, group_id, now):
            await super().check_access(session, user_id, group_id, now)
            async with seeded.begin() as writer:
                await writer.execute(delete(GroupGrant).where(GroupGrant.user_id == user_id))

    reader = RevokeAfterSnapshot(seeded, settings.timezone, settings.freshness_seconds)
    result = await reader.read(USER, "g1", Plan(Operation.NEXT_LESSON), NOW)
    assert [row.id for row in result.lessons] == ["next"]
    with pytest.raises(ServiceError, match="not_found"):
        await reader.read(USER, "g1", Plan(Operation.NEXT_LESSON), NOW)
