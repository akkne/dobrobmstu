import asyncio
import json
from dataclasses import dataclass, field

import httpx

from ai_call_service.domain.errors import ServiceError
from ai_call_service.infrastructure.sso import SSO_COOKIE

ERRORS = {
    (400, "invalid_input"),
    (400, "validation_error"),
    (401, "unauthorized"),
    (403, "forbidden"),
    (404, "not_found"),
    (409, "slot_conflict"),
    (409, "idempotency_conflict"),
}


@dataclass(frozen=True)
class PlannerHttp:
    client: httpx.AsyncClient
    origin: str
    authorization: str | None = field(repr=False)
    cookie: str | None = field(repr=False)
    lang: str

    async def request(
        self,
        method: str,
        path: str,
        body: dict[str, object] | None = None,
        key: str | None = None,
        fingerprint: str | None = None,
    ) -> dict[str, object]:
        headers = {"Accept-Language": self.lang, "Cookie": ""}
        if self.authorization is not None:
            headers["Authorization"] = self.authorization
        elif self.cookie:
            headers["Cookie"] = f"{SSO_COOKIE}={self.cookie}"
        else:
            raise ServiceError("unauthorized", 401)
        if key is not None:
            headers["Idempotency-Key"] = key
        if fingerprint is not None:
            headers["X-Request-Hash"] = fingerprint
        try:
            async with (
                asyncio.timeout(35),
                self.client.stream(
                    method, self.origin + path, json=body, headers=headers, timeout=35
                ) as response,
            ):
                raw = bytearray()
                async for chunk in response.aiter_bytes():
                    raw.extend(chunk)
                    if len(raw) > 1_048_576:
                        raise ServiceError("planner_unavailable")
                payload = json.loads(raw)
                if not isinstance(payload, dict):
                    raise TypeError
                if response.status_code in {200, 201}:
                    return payload
                code = payload.get("code")
                if isinstance(code, str) and (response.status_code, code) in ERRORS:
                    raise ServiceError(
                        "invalid_input" if code == "validation_error" else code,
                        response.status_code,
                    )
                if response.status_code == 401:
                    raise ServiceError("unauthorized", 401)
        except (TimeoutError, httpx.HTTPError, TypeError, ValueError):
            pass
        raise ServiceError("planner_unavailable")
