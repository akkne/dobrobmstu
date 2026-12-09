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
