"""Contract checks for the internal onboarding catalog."""

from __future__ import annotations

import json
import os
import subprocess
import sys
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


def test_missing_server_export_fails_closed(tmp_path: Path) -> None:
    with _client(tmp_path) as client:
        for response in (
            client.get("/api/v1/study-groups"),
            client.post(_ROUTE, json={"group": "АК1-11/6"}),
        ):
            assert response.status_code == 503
            assert response.json()["code"] == "study_group_catalog_unavailable"


def test_public_options_match_converter_and_resolver(tmp_path: Path) -> None:
    names = ["ИУ5И-12/4", "БМТ-11Б", "особая", "ИУ5И-12/4"]
    path = tmp_path / "groups.txt"
    path.write_text("\n".join(names), encoding="utf-8")
    converted = subprocess.check_output(
        [sys.executable, "-m", "portal_service.infrastructure.study_groups", str(path)],
        env={**os.environ, "PYTHONPATH": str(Path(__file__).resolve().parents[2] / "src")},
    )
    export = tmp_path / "schedule.json"
    export.write_bytes(converted)
    assert json.loads(
        subprocess.check_output(
            [sys.executable, "-m", "portal_service.infrastructure.study_groups"],
            env={
                **os.environ,
                "PYTHONPATH": str(Path(__file__).resolve().parents[2] / "src"),
                "PORTAL_SCHEDULE_FILE": str(export),
            },
        )
    ) == json.loads(converted)
    with _client(tmp_path, export) as client:
        options = client.get("/api/v1/study-groups").json()
        assert options == json.loads(converted)
        assert [(g["name"], g["faculty"], g["department"]) for g in options["groups"]] == [
            ("БМТ-11Б", "БМТ", None),
            ("ИУ5И-12/4", "ИУ", "ИУ5"),
            ("особая", None, None),
        ]
        for option in options["groups"]:
            assert client.post(_ROUTE, json={"group": option["id"]}).json()["id"] == option["id"]
        assert client.post(_ROUTE, json={"group": "АК1-11/6"}).status_code == 204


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
