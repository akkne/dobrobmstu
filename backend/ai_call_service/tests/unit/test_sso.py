from uuid import uuid4

import httpx
import pytest

from ai_call_service.domain.errors import ServiceError
from ai_call_service.infrastructure.sso import SsoSessions


@pytest.mark.parametrize(
    "authorization,cookie,expected",
    [
        ("Bearer synthetic", "other", {"authorization": "Bearer synthetic"}),
        (None, "synthetic", {"cookie": "__Host-sso=synthetic"}),
    ],
)
async def test_real_sso_contract_and_header_priority(authorization, cookie, expected):
    user_id = uuid4()

    def handle(request):
        assert request.url.path == "/api/v1/users/me"
        for key in ("authorization", "cookie"):
            assert request.headers.get(key) == expected.get(key)
        return httpx.Response(200, json={"id": str(user_id), "role": "student", "disabled": False})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as client:
        assert (
            await SsoSessions(client, "http://sso").authenticate(authorization, cookie) == user_id
        )


@pytest.mark.parametrize(
    "status,code",
    [
        (401, "unauthorized"),
        (403, "unauthorized"),
        (503, "sso_unavailable"),
        (302, "sso_unavailable"),
    ],
)
async def test_revoked_session_and_sso_outage_are_distinct(status, code):
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda r: httpx.Response(status))
    ) as client:
        with pytest.raises(ServiceError, match=code):
            await SsoSessions(client, "http://sso").authenticate("Bearer expired", None)


async def test_invalid_authorization_cannot_fallback_to_cookie():
    async with httpx.AsyncClient() as client:
        with pytest.raises(ServiceError, match="unauthorized"):
            await SsoSessions(client, "http://sso").authenticate("Basic invalid", "valid-cookie")
