import os
import re
from dataclasses import dataclass, field
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError


def origin(value: str, name: str) -> str:
    try:
        parsed = urlsplit(value)
        if (
            parsed.scheme not in {"http", "https"}
            or not parsed.hostname
            or parsed.username
            or parsed.password
            or parsed.path not in {"", "/"}
            or parsed.query
            or parsed.fragment
        ):
            raise ValueError(name)
        _ = parsed.port
    except ValueError:
        raise ValueError(name) from None
    return value.rstrip("/")


@dataclass(frozen=True)
class Settings:
    database_url: str
    sso_url: str
    llm_url: str
    model: str
    timezone: ZoneInfo
    max_parameters: int = 8_000_000_000
    context_length: int = 8192
    output_tokens: int = 512
    timeout_seconds: int = 120
    freshness_seconds: int = 900
    keep_alive: str | int = "30m"
    temperature: float = 0
    max_concurrent_requests: int = 1
    max_queued_requests: int = 1
    queue_timeout_ms: int = 50
    context_url: str | None = None
    context_service_token: str = field(default="", repr=False)
    context_timeout_seconds: int = 8

    @classmethod
    def load(cls) -> "Settings":
        def integer(name: str, default: int, maximum: int | None = None, minimum: int = 1) -> int:
            try:
                value = int(os.getenv(name, str(default)))
                if value < minimum or (maximum is not None and value > maximum):
                    raise ValueError
                return value
            except ValueError:
                raise ValueError(name) from None

        context = os.getenv("AI_CONTEXT_URL", "")
        context_url = origin(context, "AI_CONTEXT_URL") if context else None
        context_token = os.getenv("AI_CONTEXT_SERVICE_TOKEN", "")
        if context_url is not None and not (
            32 <= len(context_token) <= 256 and all(32 < ord(c) < 127 for c in context_token)
        ):
            raise ValueError("AI_CONTEXT_SERVICE_TOKEN")
        database = os.getenv("AI_DATABASE_URL", "")
        if database or context_url is None:
            try:
                url = make_url(database)
                if (
                    url.drivername != "postgresql+asyncpg"
                    or not url.host
                    or not url.username
                    or not url.database
                    or not 0 < (url.port or 5432) < 65536
                ):
                    raise ValueError
            except (ArgumentError, ValueError):
                raise ValueError("AI_DATABASE_URL") from None
        if os.getenv("LLM_PROVIDER", "ollama") != "ollama":
            raise ValueError("LLM_PROVIDER")
        model = os.getenv("LLM_MODEL", "qwen3.5:4b")
        if not model or len(model) > 200 or any(c.isspace() for c in model):
            raise ValueError("LLM_MODEL")
        try:
            timezone = ZoneInfo(os.getenv("AI_UNIVERSITY_TIMEZONE", "Europe/Moscow"))
        except (ValueError, ZoneInfoNotFoundError):
            raise ValueError("AI_UNIVERSITY_TIMEZONE") from None
        try:
            temperature = float(os.getenv("LLM_TEMPERATURE", "0"))
            if not 0 <= temperature <= 2:
                raise ValueError
        except ValueError:
            raise ValueError("LLM_TEMPERATURE") from None
        keep_alive = os.getenv("OLLAMA_KEEP_ALIVE", "30m")
        if not re.fullmatch(r"(?:-1|0|[1-9][0-9]{0,4}[smh])", keep_alive):
            raise ValueError("OLLAMA_KEEP_ALIVE")
        return cls(
            database,
            origin(os.getenv("AI_SSO_URL", "http://sso:8080"), "AI_SSO_URL"),
            origin(os.getenv("LLM_BASE_URL", "http://ollama:11434"), "LLM_BASE_URL"),
            model,
            timezone,
            integer("LLM_MAX_PARAMETERS", 8_000_000_000, 8_000_000_000),
            integer("LLM_CONTEXT_LENGTH", 8192, 32768),
            integer("LLM_MAX_OUTPUT_TOKENS", 512, 2048),
            integer("LLM_TIMEOUT_SECONDS", 120, 300),
            integer("AI_FRESHNESS_SECONDS", 900, 3600),
            int(keep_alive) if keep_alive in {"-1", "0"} else keep_alive,
            temperature,
            integer("LLM_MAX_CONCURRENT_REQUESTS", 1),
            integer("LLM_MAX_QUEUED_REQUESTS", 1, minimum=0),
            integer("LLM_QUEUE_TIMEOUT_MS", 50),
            context_url,
            context_token,
            integer("AI_CONTEXT_TIMEOUT_SECONDS", 8, 30),
        )
