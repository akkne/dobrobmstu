import os
from collections.abc import AsyncIterator
from datetime import timedelta
from pathlib import Path
from uuid import UUID

import pytest
from alembic import command
from alembic.config import Config
from conftest import NOW
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from ai_call_service.infrastructure.models import (
    Base,
    GroupGrant,
    LessonRow,
    ProjectionState,
    TeacherRow,
)
from ai_call_service.infrastructure.projections import PostgresProjections

USER = UUID("00000000-0000-0000-0000-000000000001")


@pytest.fixture(scope="session")
def database_url():
    url = os.getenv("AI_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Set AI_TEST_DATABASE_URL to a dedicated PostgreSQL database ending in _test")
    if not (make_url(url).database or "").endswith("_test"):
        pytest.fail("AI_TEST_DATABASE_URL database must end in _test; tests delete rows")
    previous = os.environ.get("AI_DATABASE_URL")
    os.environ["AI_DATABASE_URL"] = url
    config = Config(str(Path(__file__).parents[2] / "alembic.ini"))
    command.upgrade(config, "head")
    command.upgrade(config, "head")
    command.check(config)
    yield url
    if previous is None:
        os.environ.pop("AI_DATABASE_URL", None)
    else:
        os.environ["AI_DATABASE_URL"] = previous


@pytest.fixture
async def db(database_url) -> AsyncIterator[async_sessionmaker[AsyncSession]]:
    engine = create_async_engine(
        database_url, isolation_level="REPEATABLE READ", hide_parameters=True
    )
    try:
        async with engine.begin() as connection:
            for table in reversed(Base.metadata.sorted_tables):
                await connection.execute(table.delete())
        yield async_sessionmaker(engine, expire_on_commit=False)
    finally:
        await engine.dispose()


@pytest.fixture
async def seeded(db):
    async with db.begin() as session:
        session.add_all(
            [
                ProjectionState(source="access", scope=str(USER), synced_at=NOW),
                ProjectionState(
                    source="lessons",
                    scope="g1",
                    synced_at=NOW,
                    coverage_start=NOW - timedelta(days=1),
                    coverage_end=NOW + timedelta(days=7),
                ),
                ProjectionState(source="teachers", scope="g1", synced_at=NOW),
                GroupGrant(user_id=USER, group_id="g1"),
                TeacherRow(id="t1", display_name="Ada"),
                LessonRow(
                    id="current",
                    group_id="g1",
                    subject_id="s1",
                    title="Current",
                    teacher_id="t1",
                    starts_at=NOW - timedelta(minutes=10),
                    ends_at=NOW + timedelta(hours=1),
                    room="101",
                    status="scheduled",
                ),
                LessonRow(
                    id="cancelled",
                    group_id="g1",
                    subject_id="s1",
                    title="Cancelled",
                    teacher_id="t1",
                    starts_at=NOW,
                    ends_at=NOW + timedelta(hours=1),
                    room="102",
                    status="cancelled",
                ),
                LessonRow(
                    id="next",
                    group_id="g1",
                    subject_id="s1",
                    title="Math",
                    teacher_id="t1",
                    starts_at=NOW + timedelta(hours=1),
                    ends_at=NOW + timedelta(hours=2),
                    room=None,
                    status="scheduled",
                ),
                LessonRow(
                    id="private",
                    group_id="other",
                    subject_id="s2",
                    title="Secret",
                    teacher_id="t1",
                    starts_at=NOW,
                    ends_at=NOW + timedelta(hours=1),
                    room="secret",
                    status="scheduled",
                ),
            ]
        )
    return db


@pytest.fixture
def projections(db, settings):
    return PostgresProjections(db, settings.timezone, settings.freshness_seconds)
