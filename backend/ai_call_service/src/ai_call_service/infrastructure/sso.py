from uuid import UUID

import httpx
from pydantic import BaseModel, ConfigDict, ValidationError

from ai_call_service.domain.errors import ServiceError

SSO_COOKIE = "__Host-sso"


class Profile(BaseModel):
    model_config = ConfigDict(extra="ignore", strict=True)
    id: str
    role: str
    disabled: bool


class SsoSessions:
    def __init__(self, client: httpx.AsyncClient, base_url: str) -> None:
        self.client = client
        self.url = base_url + "/api/v1/users/me"

    async def authenticate(self, authorization: str | None, cookie: str | None) -> UUID:
        headers: dict[str, str] = {}
        if authorization is not None:
            if (
                len(authorization) > 4096
                or not authorization.isascii()
                or not authorization.lower().startswith("bearer ")
                or any(ord(c) < 32 for c in authorization)
            ):
                raise ServiceError("unauthorized", 401)
            headers["Authorization"] = authorization
        elif cookie:
            if (
                len(cookie) > 4096
                or not cookie.isascii()
                or any(ord(c) < 33 or c in ";," for c in cookie)
            ):
                raise ServiceError("unauthorized", 401)
            headers["Cookie"] = f"{SSO_COOKIE}={cookie}"
        else:
            raise ServiceError("unauthorized", 401)
        try:
            response = await self.client.get(self.url, headers=headers, timeout=5)
            if response.status_code in {401, 403}:
                raise ServiceError("unauthorized", 401)
            response.raise_for_status()
            profile = Profile.model_validate(response.json())
            if profile.disabled or profile.role not in {"student", "teacher", "lead", "admin"}:
                raise ServiceError("unauthorized", 401)
            return UUID(profile.id)
        except (httpx.HTTPError, ValidationError, ValueError):
            raise ServiceError("sso_unavailable") from None
