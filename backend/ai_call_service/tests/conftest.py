from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from ai_call_service.infrastructure.settings import Settings

NOW = datetime.fromisoformat("2026-12-09T12:00:00+03:00")


@pytest.fixture
def settings():
    return Settings(
        "postgresql+asyncpg://test@localhost/ai_call_test",
        "http://sso",
        "http://ollama",
        "candidate:4b",
        ZoneInfo("Europe/Moscow"),
    )
