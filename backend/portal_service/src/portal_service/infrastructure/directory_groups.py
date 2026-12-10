"""Check directory-backed calendar preferences in the caller's session."""

from __future__ import annotations

import re

import httpx

from portal_service.domain.errors import UnauthorizedError, UpstreamUnavailableError


async def readable_group(
    origin: str | None, group: str, authorization: str | None, cookie: str | None
) -> bool:
    if not origin or group in {".", ".."} or not re.fullmatch(r"[A-Za-z0-9._-]{1,128}", group):
        return False
    headers = (
        {"Authorization": authorization} if authorization else {"Cookie": f"__Host-sso={cookie}"}
    )
    try:
        async with httpx.AsyncClient(timeout=5, trust_env=False) as client:
            response = await client.get(f"{origin}/api/v1/groups/{group}", headers=headers)
        if response.status_code in {403, 404}:
            return False
        if response.status_code == 401:
            raise UnauthorizedError()
        response.raise_for_status()
        card = response.json()
        if not isinstance(card, dict) or card.get("id") != group:
            raise UpstreamUnavailableError()
        return True
    except (httpx.HTTPError, ValueError) as exc:
        raise UpstreamUnavailableError() from exc
