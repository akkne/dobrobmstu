"""SSO /api/v1/users/me identity client."""

from __future__ import annotations

import logging

import httpx

from portal_service.domain.errors import UnauthorizedError, UpstreamUnavailableError
from portal_service.domain.models import Caller, Role

logger = logging.getLogger(__name__)


class SsoIdentityClient:
    """Validates bearer token or __Host-sso cookie against SSO /api/v1/users/me."""

    def __init__(self, sso_origin: str, timeout_seconds: float = 5.0) -> None:
        self._endpoint = f"{sso_origin}/api/v1/users/me"
        self._timeout = timeout_seconds

    async def authenticate(self, authorization: str | None, cookie_sso: str | None) -> Caller:
        """Resolve caller profile from SSO without trusting client role headers."""
        headers: dict[str, str] = {}
        cookies: dict[str, str] = {}
        if authorization and authorization.strip():
            headers["Authorization"] = authorization.strip()
        elif cookie_sso and cookie_sso.strip():
            cookies["__Host-sso"] = cookie_sso.strip()
        else:
            raise UnauthorizedError()

        try:
            async with httpx.AsyncClient(timeout=self._timeout) as client:
                resp = await client.get(self._endpoint, headers=headers, cookies=cookies)
        except httpx.HTTPError as exc:
            logger.warning("SSO identity lookup failed: %s", type(exc).__name__)
            raise UpstreamUnavailableError() from exc

        if resp.status_code == 401:
            raise UnauthorizedError()
        if resp.status_code >= 500:
            raise UpstreamUnavailableError()
        if resp.status_code != 200:
            raise UnauthorizedError()

        data = resp.json()
        role_val = data.get("role")
        if role_val not in ("student", "teacher", "lead", "admin"):
            raise UnauthorizedError()
        role: Role = role_val
        return Caller(
            id=str(data["id"]),
            email=str(data["email"]),
            display_name=str(data["displayName"]),
            role=role,
            lead_group_id=data.get("leadGroupId"),
        )
