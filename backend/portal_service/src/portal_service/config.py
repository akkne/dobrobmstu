"""Validated runtime configuration for portal_service."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from zoneinfo import ZoneInfo


@dataclass(frozen=True)
class Settings:
    """Process configuration validated at startup."""

    sso_origin: str
    db_path: Path
    schedule_file: Path | None
    timezone_name: str
    bind_host: str
    port: int
    directory_origin: str | None = None

    @property
    def tz(self) -> ZoneInfo:
        """Return configured IANA timezone."""
        return ZoneInfo(self.timezone_name)


def load_settings(env: dict[str, str] | None = None) -> Settings:
    """Read and validate portal_service settings from environment."""
    source = os.environ if env is None else env
    sso_origin = source.get("PORTAL_SSO_ORIGIN", "http://127.0.0.1:8001").strip().rstrip("/")
    if not sso_origin.startswith(("http://", "https://")):
        raise ValueError("PORTAL_SSO_ORIGIN must start with http:// or https://")

    db_raw = source.get("PORTAL_DB_PATH", "backend/portal_service/data/portal.sqlite3").strip()
    if not db_raw:
        raise ValueError("PORTAL_DB_PATH must not be empty")

    schedule_raw = source.get("PORTAL_SCHEDULE_FILE", "schedule tables/bmstu-schedule.json").strip()
    schedule_file: Path | None = Path(schedule_raw) if schedule_raw else None

    timezone_name = source.get("PORTAL_TIMEZONE", "Europe/Moscow").strip() or "Europe/Moscow"
    ZoneInfo(timezone_name)

    bind_host = source.get("PORTAL_BIND_HOST", "127.0.0.1").strip() or "127.0.0.1"
    port_raw = source.get("PORTAL_PORT", "8004").strip()
    port = int(port_raw)
    if port <= 0 or port > 65535:
        raise ValueError("PORTAL_PORT must be between 1 and 65535")

    directory = source.get("PORTAL_DIRECTORY_ORIGIN", "").strip().rstrip("/")
    if directory and not directory.startswith(("http://", "https://")):
        raise ValueError("PORTAL_DIRECTORY_ORIGIN must start with http:// or https://")

    return Settings(
        sso_origin=sso_origin,
        db_path=Path(db_raw),
        schedule_file=schedule_file,
        timezone_name=timezone_name,
        bind_host=bind_host,
        port=port,
        directory_origin=directory or None,
    )
