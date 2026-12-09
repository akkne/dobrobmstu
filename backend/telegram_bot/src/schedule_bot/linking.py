import re
from uuid import UUID

import aiohttp
from aiohttp import web

from .users import Users

LINK = "/api/v1/users/me/telegram-link"


def add_link_routes(
    app: web.Application, users: Users, session: aiohttp.ClientSession, sso: str, bot_name: str
) -> None:
    if not re.fullmatch(r"[A-Za-z0-9_]{3,32}", bot_name):
        raise ValueError("Invalid Telegram bot username")

    async def handle(request: web.Request) -> web.Response:
        auth = request.headers.get("Authorization")
        if auth is None and (cookie := request.cookies.get("__Host-sso")):
            auth = f"Bearer {cookie}"
        if not auth:
            return web.json_response(
                {"code": "unauthorized"}, status=401, headers={"Cache-Control": "no-store"}
            )
        try:
            async with session.get(
                sso + "/api/v1/users/me", headers={"Authorization": auth}, allow_redirects=False
            ) as response:
                if response.status in (401, 403):
                    return web.json_response(
                        {"code": "unauthorized"}, status=401, headers={"Cache-Control": "no-store"}
                    )
                if response.status != 200:
                    return web.json_response({"code": "sso_unavailable"}, status=503)
                owner = UUID((await response.json())["id"])
        except (aiohttp.ClientError, TimeoutError, ValueError, KeyError):
            return web.json_response({"code": "sso_unavailable"}, status=503)
        headers = {"Cache-Control": "no-store"}
        if request.method == "POST":
            token, expires = await users.issue(owner)
            return web.json_response(
                {"url": f"https://t.me/{bot_name}?start={token}", "expiresAt": expires.isoformat()},
                status=201,
                headers=headers,
            )
        if request.method == "DELETE":
            await users.unlink(owner)
            return web.Response(status=204, headers=headers)
        return web.json_response({"linked": await users.linked(owner)}, headers=headers)

    app.router.add_get(LINK, handle)
    app.router.add_post(LINK, handle)
    app.router.add_delete(LINK, handle)
