import os

url = os.environ.get("TEST_DATABASE_URL", "")

if url:
    os.environ["DATABASE_URL"] = url

os.environ.setdefault("ORGANIZER_KEY", "test-organizer-only")
os.environ.setdefault("WEBHOOK_ALLOWED_NETWORKS", "127.0.0.1/32")

import httpx  # noqa: E402
import pytest_asyncio  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.infrastructure.database import Session, engine  # noqa: E402
from app.infrastructure.models import Setting  # noqa: E402
from app.main import app  # noqa: E402
from app.testing.seed import seed  # noqa: E402


@pytest_asyncio.fixture
async def database():
    if not url.endswith("/volga_test"):
        raise RuntimeError(
            "Запустите scripts/test.sh или укажите TEST_DATABASE_URL с БД volga_test",
        )

    async with Session.begin() as session:
        await session.execute(
            text(
                "TRUNCATE settings, groups, buildings, services, subjects, "
                "weeks, documents CASCADE",
            ),
        )

        await session.execute(text("TRUNCATE faults, audit CASCADE"))

        await seed(session)
        session.add(Setting(key="clock", value={"fixed": "2026-09-01T00:00:00+00:00"}))

    yield
    await engine.dispose()


@pytest_asyncio.fixture
async def client(database):
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://platform",
    ) as client:
        yield client


@pytest_asyncio.fixture
async def tokens(client):
    result = {}

    for username in ("student1", "student2", "teacher1", "admin1"):
        response = await client.post(
            "/auth/token",
            json={"username": username, "password": "volga-demo"},
        )

        assert response.status_code == 200, response.text

        result[username] = {
            "Authorization": f"Bearer {response.json()['access_token']}"
        }

    return result


@pytest_asyncio.fixture
async def organizer(database):
    from app.organizer import app as organizer_app

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=organizer_app),
        base_url="http://organizer",
        headers={"X-Organizer-Key": "test-organizer-only"},
    ) as client:
        yield client
