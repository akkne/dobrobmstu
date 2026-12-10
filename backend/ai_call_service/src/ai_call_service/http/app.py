import asyncio
import logging
from collections.abc import AsyncIterator, Callable
from contextlib import (
    AbstractContextManager,
    AsyncExitStack,
    asynccontextmanager,
    nullcontext,
    suppress,
)
from datetime import UTC, datetime
from uuid import uuid4

import httpx
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from starlette.middleware.base import RequestResponseEndpoint
from starlette.responses import Response
from starlette.types import Lifespan

from ai_call_service.application.ports import Planner, Projections, Sessions
from ai_call_service.application.questions import Questions
from ai_call_service.domain.errors import ServiceError
from ai_call_service.http.body_limit import BodyLimit
from ai_call_service.http.contracts import AnswerOutput, QuestionInput, SourceOutput
from ai_call_service.http.errors import MESSAGES
from ai_call_service.http.request_slots import RequestSlots
from ai_call_service.infrastructure.ai_context import ContextProjections
from ai_call_service.infrastructure.ollama import OllamaPlanner
from ai_call_service.infrastructure.projections import PostgresProjections
from ai_call_service.infrastructure.settings import Settings
from ai_call_service.infrastructure.sso import SSO_COOKIE, SsoSessions

logger = logging.getLogger("ai_call_service")


def language(request: Request) -> str:
    # Same default as SSO; examine preferred language, including en-US.
    preferred = request.headers.get("Accept-Language", "ru").split(",")[0].split(";")[0]
    return "en" if preferred.strip().lower().split("-")[0] == "en" else "ru"


def build_app(
    settings: Settings,
    sessions: Sessions,
    projections: Projections,
    planner: Planner,
    clock: Callable[[], datetime],
    lifespan: Lifespan[FastAPI] | None = None,
    context_session: Callable[[str | None, str | None], AbstractContextManager[None]] | None = None,
) -> FastAPI:
    questions = Questions(projections, planner, settings.timezone)
    slots = RequestSlots(
        settings.max_concurrent_requests, settings.max_queued_requests, settings.queue_timeout_ms
    )
    model_ready = False
    check_lock = asyncio.Lock()

    async def check_model() -> None:
        nonlocal model_ready
        async with check_lock:
            if not model_ready:
                await planner.check()
                model_ready = True

    async def warm_model() -> None:
        try:
            await check_model()
        except ServiceError as error:
            logger.warning("Ollama startup warmup failed: %s", error.code)
        else:
            logger.info("Ollama startup warmup completed")

    @asynccontextmanager
    async def startup(app: FastAPI) -> AsyncIterator[None]:
        async with AsyncExitStack() as stack:
            if lifespan is not None:
                await stack.enter_async_context(lifespan(app))
            warmup = asyncio.create_task(warm_model())
            try:
                yield
            finally:
                warmup.cancel()
                with suppress(asyncio.CancelledError):
                    await warmup

    app = FastAPI(lifespan=startup)
    app.add_middleware(BodyLimit)

    @app.middleware("http")
    async def private_response(request: Request, call_next: RequestResponseEndpoint) -> Response:
        request.state.request_id = uuid4().hex
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(ServiceError)
    async def failure(request: Request, error: ServiceError) -> JSONResponse:
        request_id = getattr(request.state, "request_id", uuid4().hex)
        logger.warning("request_id=%s code=%s", request_id, error.code)
        pair = MESSAGES[error.code]
        return JSONResponse(
            status_code=error.status,
            content={
                "code": error.code,
                "message": pair[language(request) == "en"],
                "requestId": request_id,
            },
        )

    @app.exception_handler(RequestValidationError)
    async def validation(request: Request, error: RequestValidationError) -> JSONResponse:
        return await failure(request, ServiceError("invalid_input", 400))

    @app.exception_handler(SQLAlchemyError)
    @app.exception_handler(OSError)
    @app.exception_handler(TimeoutError)
    async def database(request: Request, error: Exception) -> JSONResponse:
        return await failure(request, ServiceError("database_unavailable"))

    @app.post("/api/v1/assistant/questions", response_model=AnswerOutput)
    async def ask(body: QuestionInput, request: Request) -> AnswerOutput:
        authorization = request.headers.get("Authorization")
        cookie = request.cookies.get(SSO_COOKIE)
        user = await sessions.authenticate(authorization, cookie)
        async with slots.acquire():
            with context_session(authorization, cookie) if context_session else nullcontext():
                answer = await questions.ask(
                    user, body.groupId, body.question, language(request), clock(), check_model
                )
            return AnswerOutput(
                text=answer.text,
                sources=[
                    SourceOutput(
                        kind=s.kind,
                        id=s.id,
                        groupId=s.group_id,
                        startsAt=s.starts_at,
                    )
                    for s in answer.sources
                ],
            )

    @app.get("/health/ready")
    async def ready() -> dict[str, str]:
        await projections.ready()
        await check_model()
        await planner.available()
        return {"status": "ready"}

    return app


def create_app() -> FastAPI:
    settings = Settings.load()
    sso_client = httpx.AsyncClient(follow_redirects=False, trust_env=False)
    model_client = httpx.AsyncClient(follow_redirects=False, trust_env=False)
    context_client = None
    context_session = None
    engine = None
    projections: Projections
    if settings.context_url is not None:
        context_client = httpx.AsyncClient(follow_redirects=False, trust_env=False)
        adapter = ContextProjections(
            context_client,
            settings.context_url,
            settings.context_service_token,
            settings.context_timeout_seconds,
        )
        projections = adapter
        context_session = adapter.session
    else:
        engine = create_async_engine(
            settings.database_url,
            isolation_level="REPEATABLE READ",
            connect_args={
                "server_settings": {"default_transaction_read_only": "on"},
                "timeout": 5,
                "command_timeout": 10,
            },
            pool_size=5,
            max_overflow=0,
            hide_parameters=True,
        )
        projections = PostgresProjections(
            async_sessionmaker(engine), settings.timezone, settings.freshness_seconds
        )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            await sso_client.aclose()
            await model_client.aclose()
            if context_client is not None:
                await context_client.aclose()
            if engine is not None:
                await engine.dispose()

    return build_app(
        settings,
        SsoSessions(sso_client, settings.sso_url),
        projections,
        OllamaPlanner(model_client, settings),
        lambda: datetime.now(UTC),
        lifespan,
        context_session,
    )
