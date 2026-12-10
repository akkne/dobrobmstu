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
    planner_url: str = "http://planner:8080"

    context_provider: str = "postgres"
    context_url: str = "http://ai-context:8080"
    context_key: str = field(default="", repr=False)
    context_timeout_seconds: int = 32
    planning_output_tokens: int = 1024
    support_api_key: str = ""
    support_context_key: str = ""
    support_context_url: str = "http://ai-context:8080"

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

        provider = os.getenv("AI_CONTEXT_PROVIDER", "postgres")
        if provider not in {"context", "postgres"}:
            raise ValueError("AI_CONTEXT_PROVIDER")
        key = os.getenv("CONTEXT_SERVICE_KEY", "")
        if provider == "context" and (
            not key or len(key) > 1024 or not all(33 <= ord(c) <= 126 for c in key)
        ):
            raise ValueError("CONTEXT_SERVICE_KEY")
        database = os.getenv("AI_DATABASE_URL", "")
        if provider == "postgres":
            cls.validate_database(database)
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
        support_key = os.getenv("AI_SUPPORT_API_KEY", "")
        documents_key = os.getenv("AI_SUPPORT_CONTEXT_KEY", "")
        if (support_key or documents_key) and not all(
            re.fullmatch(r"[A-Za-z0-9_-]{32,}", support_value)
            for support_value in (support_key, documents_key)
        ):
            raise ValueError("AI_SUPPORT_API_KEY / AI_SUPPORT_CONTEXT_KEY")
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
            origin(os.getenv("AI_PLANNER_URL", "http://planner:8080"), "AI_PLANNER_URL"),
            provider,
            origin(os.getenv("AI_CONTEXT_URL", "http://ai-context:8080"), "AI_CONTEXT_URL"),
            key,
            integer("AI_CONTEXT_TIMEOUT_SECONDS", 32, 60),
            integer("LLM_PLANNING_OUTPUT_TOKENS", 1024, 2048, minimum=128),
            support_key,
            documents_key,
            origin(
                os.getenv("AI_SUPPORT_CONTEXT_URL", "http://ai-context:8080"),
                "AI_SUPPORT_CONTEXT_URL",
            ),
        )

    @staticmethod
    def validate_database(database: str) -> None:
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
