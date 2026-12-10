"""Contract checks for the internal onboarding catalog."""

from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from portal_service.config import load_settings
from portal_service.http.app import create_app

_ROUTE = "/internal/v1/study-groups/resolve"


def _client(tmp_path: Path, schedule_file: Path | None = None) -> TestClient:
    settings = load_settings(
        {
            "PORTAL_DB_PATH": str(tmp_path / "portal.sqlite3"),
            "PORTAL_SCHEDULE_FILE": str(schedule_file) if schedule_file else "",
        }
    )
    return TestClient(create_app(settings=settings))


def test_resolve_group_without_export_uses_known_names(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        response = client.post(_ROUTE, json={"group": " ак1 – 11 / 6 "})
        assert response.status_code == 200
        assert response.json() == {"id": "АК1-11/6", "name": "АК1-11/6"}
        assert client.post(_ROUTE, json={"group": "АК1-11"}).status_code == 204
        assert client.post(_ROUTE, json={"group": "НЕИЗВЕСТНАЯ-999"}).status_code == 204


def test_resolve_group_uses_configured_export_and_rejects_ambiguous_names(tmp_path: Path) -> None:
    path = tmp_path / "catalog.json"
    path.write_text(
        json.dumps({"groups": [{"name": "ГТ1-10"}, {"name": "ТК9-42"}, {"name": "ТК9—42"}]}),
        encoding="utf-8",
    )
    with _client(tmp_path, path) as client:
        response = client.post(_ROUTE, json={"group": " гт1 − 10 "})
        assert response.status_code == 200
        assert response.json() == {"id": "ГТ1-10", "name": "ГТ1-10"}
        assert client.post(_ROUTE, json={"group": "тк9 – 42"}).status_code == 204
        assert client.post(_ROUTE, json={"group": "ТК9—42"}).json()["name"] == "ТК9—42"
        assert client.post(_ROUTE, json={"group": "АК1-11/6"}).status_code == 204
