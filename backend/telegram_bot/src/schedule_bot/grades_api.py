import logging
import re
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from hashlib import sha256

from aiohttp import web

from .events import Events
from .users import Users

LINK_PATH = "/v1/grades/link"
CHANGES_PATH = "/v1/grades/changes"
logger = logging.getLogger(__name__)


def create_app(store: Users, clock: Callable[[], datetime], events: Events) -> web.Application:
    async def authenticate(request: web.Request) -> tuple[str, int]:
        authorization = request.headers.get("Authorization", "")
        if re.fullmatch(r"Bearer [A-Za-z0-9_-]{43}", authorization) is None:
            raise web.HTTPUnauthorized()
        link_hash = sha256(authorization[7:].encode()).hexdigest()
        chat_id = await store.grades_recipient(link_hash)
        if chat_id is None:
            raise web.HTTPUnauthorized()
        return link_hash, chat_id

    async def link(request: web.Request) -> web.Response:
        _, chat_id = await authenticate(request)
        preferences = await store.get(chat_id)
        return web.json_response({"chat_id": chat_id, "language": preferences.language})

    async def enqueue(request: web.Request) -> web.Response:
        link_hash, _ = await authenticate(request)
        try:
            payload = await request.json()
        except (ValueError, UnicodeError) as error:
            raise web.HTTPBadRequest() from error
        event_id = payload.get("event_id") if isinstance(payload, dict) else None
        text = payload.get("text") if isinstance(payload, dict) else None
        try:
            length = len(text.encode("utf-16-le")) // 2 if isinstance(text, str) else 0
        except UnicodeEncodeError as error:
            raise web.HTTPUnprocessableEntity() from error
        if (
            not isinstance(event_id, str)
            or re.fullmatch(r"[a-f0-9]{64}", event_id) is None
            or not isinstance(text, str)
            or not 1 <= length <= 3800
        ):
            raise web.HTTPUnprocessableEntity()
        recipient = await store.grades_identity(link_hash)
        if recipient is None:
            raise web.HTTPUnauthorized()
        await events.publish(
            recipient,
            "grades/" + event_id,
            "grades",
            text,
            clock() + timedelta(days=1),
            source=link_hash,
        )
        return web.Response(status=204)

    app = web.Application(client_max_size=32_000)
    app.router.add_get(LINK_PATH, link)
    app.router.add_post(CHANGES_PATH, enqueue)
    return app


@asynccontextmanager
async def closeable_server(app: web.Application, host: str, port: int) -> AsyncIterator[None]:
    runner = web.AppRunner(app, access_log=None)
    await runner.setup()
    try:
        await web.TCPSite(runner, host, port).start()
        yield
    finally:
        await runner.cleanup()
