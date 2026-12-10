import pytest

from ai_call_service.infrastructure.settings import Settings, origin


@pytest.mark.parametrize(
    "value",
    [
        "http://user:pass@host",
        "http://host/path",
        "file:///x",
        "http://host/?token=x",
        "http://host/#x",
        "http://host:bad",
    ],
)
def test_only_origins_allowed(value):
    with pytest.raises(ValueError, match="AI_SSO_URL"):
        origin(value, "AI_SSO_URL")


@pytest.mark.parametrize(
    "name,value",
    [
        ("LLM_MAX_PARAMETERS", "8000000001"),
        ("LLM_MAX_PARAMETERS", "0"),
        ("LLM_PROVIDER", "cloud"),
        ("LLM_MAX_CONCURRENT_REQUESTS", "0"),
        ("LLM_MAX_QUEUED_REQUESTS", "-1"),
        ("LLM_QUEUE_TIMEOUT_MS", "0"),
        ("OLLAMA_KEEP_ALIVE", "-2"),
        ("OLLAMA_KEEP_ALIVE", "ten minutes"),
        ("LLM_TEMPERATURE", "nan"),
        ("AI_UNIVERSITY_TIMEZONE", "invalid"),
    ],
)
def test_configuration_rejects_invalid_settings_without_echoing_secrets(monkeypatch, name, value):
    monkeypatch.setenv("AI_DATABASE_URL", "postgresql+asyncpg://test@localhost/ai_call")
    monkeypatch.setenv(name, value)
    with pytest.raises(ValueError, match=f"^{name}$"):
        Settings.load()


@pytest.mark.parametrize(
    "raw,expected",
    [(None, "30m"), ("-1", -1), ("0", 0), ("30m", "30m"), ("24h", "24h"), ("45s", "45s")],
)
def test_keep_alive_preserves_duration_strings_and_parses_special_values(
    monkeypatch, raw, expected
):
    monkeypatch.setenv("AI_DATABASE_URL", "postgresql+asyncpg://test@localhost/ai_call")
    if raw is None:
        monkeypatch.delenv("OLLAMA_KEEP_ALIVE", raising=False)
    else:
        monkeypatch.setenv("OLLAMA_KEEP_ALIVE", raw)
    assert Settings.load().keep_alive == expected


def test_backend_parallelism_has_independent_execution_and_queue_limits(monkeypatch):
    monkeypatch.setenv("AI_DATABASE_URL", "postgresql+asyncpg://test@localhost/ai_call")
    monkeypatch.setenv("LLM_MAX_CONCURRENT_REQUESTS", "8")
    monkeypatch.setenv("LLM_MAX_QUEUED_REQUESTS", "0")
    monkeypatch.setenv("LLM_QUEUE_TIMEOUT_MS", "500")
    settings = Settings.load()
    assert settings.max_concurrent_requests == 8
    assert settings.max_queued_requests == 0
    assert settings.queue_timeout_ms == 500


def test_remote_context_supports_running_without_database_credentials(monkeypatch):
    monkeypatch.delenv("AI_DATABASE_URL", raising=False)
    monkeypatch.setenv("AI_CONTEXT_URL", "http://ai-context:8080")
    monkeypatch.setenv("AI_CONTEXT_SERVICE_TOKEN", "ci-secret" * 5)
    settings = Settings.load()
    assert settings.context_url == "http://ai-context:8080"
    assert not settings.database_url
    assert "ci-secret" not in repr(settings)


def test_remote_context_requires_service_authentication(monkeypatch):
    monkeypatch.delenv("AI_DATABASE_URL", raising=False)
    monkeypatch.setenv("AI_CONTEXT_URL", "http://ai-context:8080")
    monkeypatch.setenv("AI_CONTEXT_SERVICE_TOKEN", "too-short")
    with pytest.raises(ValueError, match="AI_CONTEXT_SERVICE_TOKEN"):
        Settings.load()
