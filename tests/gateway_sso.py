"""Run against a gateway with SSO_EMAIL_ENABLED=false and a test database."""

import json
import secrets
import sys
import uuid
from email.message import Message
from typing import Any
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def request(
    base: str,
    method: str,
    path: str,
    status: int,
    body: dict[str, str] | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[Any, Message]:
    data = None if body is None else json.dumps(body).encode()
    req = Request(
        base + path,
        data=data,
        method=method,
        headers={"Content-Type": "application/json", **(headers or {})},
    )
    try:
        response = urlopen(req, timeout=10)
    except HTTPError as error:
        response = error
    with response:
        if response.status != status:
            raise RuntimeError(
                f"{method} {path}: expected {status}, got {response.status}"
            )
        content = response.read()
        return (json.loads(content) if content else None), response.headers


def run(base: str) -> None:
    api = base.rstrip("/") + "/api/v1"
    email = f"gateway-{uuid.uuid4()}@example.test"
    password = secrets.token_urlsafe(24)
    profile, _ = request(
        api,
        "POST",
        "/users",
        201,
        {
            "email": email,
            "displayName": "Gateway test",
            "password": password,
        },
    )
    credentials = {"login": email, "password": password}
    try:
        session, headers = request(api, "POST", "/session", 200, credentials)
        cookie = headers["Set-Cookie"].split(";", 1)[0]
        assert cookie == "__Host-sso=" + session["accessToken"]
        assert headers["Cache-Control"] == "no-store"
        me, _ = request(api, "GET", "/users/me", 200, headers={"Cookie": cookie})
        assert me["id"] == profile["id"]
        refreshed, _ = request(
            api,
            "POST",
            "/session/refresh",
            200,
            {
                "refreshToken": session["refreshToken"],
            },
        )
        bearer = {"Authorization": "Bearer " + refreshed["accessToken"]}
        request(api, "DELETE", "/session", 204, headers=bearer)
        for language in ("ru", "en"):
            error, headers = request(
                api,
                "GET",
                "/users/me",
                401,
                headers={**bearer, "Accept-Language": language},
            )
            assert headers["Content-Language"] == language
            assert error["code"] == "unauthorized"
    finally:
        session, _ = request(api, "POST", "/session", 200, credentials)
        request(
            api,
            "DELETE",
            "/users/me",
            204,
            {"password": password},
            {"Authorization": "Bearer " + session["accessToken"]},
        )
    print(
        "Gateway + SSO: registration, session, profile, refresh, logout and cleanup passed."
    )


if __name__ == "__main__":
    run(sys.argv[1])
