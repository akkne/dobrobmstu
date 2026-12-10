import asyncio
import logging
import re
from collections.abc import AsyncIterator, Callable
from contextlib import AsyncExitStack, asynccontextmanager, suppress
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

from ai_call_service.application.ports import Planner, ReadyProjections, Sessions
from ai_call_service.application.questions import Questions
from ai_call_service.domain.errors import ServiceError
from ai_call_service.domain.models import Answer
from ai_call_service.http.body_limit import BodyLimit
from ai_call_service.http.contracts import AnswerOutput, QuestionInput, SourceOutput
from ai_call_service.http.errors import MESSAGES
from ai_call_service.http.request_slots import RequestSlots
from ai_call_service.http.support import map_support
from ai_call_service.infrastructure.ai_context import ContextProjections, ContextSession
from ai_call_service.infrastructure.ollama import OllamaPlanner
from ai_call_service.infrastructure.projections import PostgresProjections
from ai_call_service.infrastructure.settings import Settings
from ai_call_service.infrastructure.sso import SSO_COOKIE, SsoSessions
from ai_call_service.infrastructure.telegram_planner import TelegramPlanner
from ai_call_service.planning.contracts import EventRequest, ProposalRequest
from ai_call_service.planning.nlp import PlanningNlp
from ai_call_service.planning.planner_http import PlannerHttp
from ai_call_service.planning.service import Planning

logger = logging.getLogger("ai_call_service")


def language(request: Request) -> str:
    # Same default as SSO; examine preferred language, including en-US.
    preferred = request.headers.get("Accept-Language", "ru").split(",")[0].split(";")[0]
    return "en" if preferred.strip().lower().split("-")[0] == "en" else "ru"


def build_app(
    settings: Settings,
    sessions: Sessions,
    projections: ReadyProjections | ContextProjections,
    planner: Planner,
    clock: Callable[[], datetime],
    lifespan: Lifespan[FastAPI] | None = None,
    planner_client: httpx.AsyncClient | None = None,
    planning_nlp: PlanningNlp | None = None,
) -> FastAPI:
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
    async def ask(body: QuestionInput, request: Request, response: Response) -> AnswerOutput:
        authorization = request.headers.get("Authorization")
        cookie = request.cookies.get(SSO_COOKIE)
        user = await sessions.authenticate(authorization, cookie)
        lang = language(request)
        owner = (
            projections.for_session(authorization, cookie, lang)
            if isinstance(projections, ContextProjections)
            else projections
        )
        async with slots.acquire():
            now = clock()
            if body.groupId is not None and not isinstance(projections, ContextProjections):
                # The legacy adapter rejects unauthorized groups before probing the model.
                await owner.authorize(user, body.groupId, now)
                await check_model()
            context = owner if isinstance(owner, ContextSession) else None
            answer = await Questions(owner, planner, settings.timezone, context).ask(
                user, body.groupId, body.question, lang, now, body.previousScheduleDate
            )
            response.headers["X-Portal-Answer-Source"] = (
                "with_source" if answer.sources else "without_source"
            )
            return output(answer)

    async def planning(request: Request) -> Planning:
        authorization = request.headers.get("Authorization")
        cookie = request.cookies.get(SSO_COOKIE)
        await sessions.authenticate(authorization, cookie)
        if planner_client is None or planning_nlp is None:
            raise ServiceError("planner_unavailable")
        transport = PlannerHttp(
            planner_client, settings.planner_url, authorization, cookie, language(request)
        )
        return Planning(planning_nlp, transport, clock())

    @app.post("/api/v1/assistant/planner/events")
    async def create_event(body: EventRequest, request: Request) -> dict[str, object]:
        service = await planning(request)
        async with slots.acquire():
            keys = request.headers.getlist("Idempotency-Key")
            if len(keys) != 1:
                raise ServiceError("invalid_input", 400)
            return await service.event(body.text, keys[0])

    @app.post("/api/v1/assistant/planner/proposals")
    async def create_proposal(body: ProposalRequest, request: Request) -> dict[str, object]:
        service = await planning(request)
        async with slots.acquire():
            return await service.proposal(body)

    @app.post("/internal/v1/telegram/questions", response_model=AnswerOutput)
    async def ask_telegram(body: QuestionInput, request: Request) -> AnswerOutput:
        authorization = request.headers.get("Authorization", "")
        if re.fullmatch(r"Telegram [A-Za-z0-9_-]{1,1024}", authorization) is None:
            raise ServiceError("unauthorized", 401)
        if body.groupId is None or re.fullmatch(r"[A-Za-z0-9_-]{1,128}", body.groupId) is None:
            raise ServiceError("invalid_input", 400)
        if planner_client is None:
            raise ServiceError("planner_unavailable")
        async with slots.acquire():
            owner = TelegramPlanner(
                planner_client, settings.planner_url, settings.timezone, authorization
            )
            user = await owner.identify()
            now = clock()
            await owner.authorize(user, body.groupId, now)
            await check_model()
            answer = await Questions(owner, planner, settings.timezone).ask(
                user, body.groupId, body.question, language(request), now
            )
            return output(answer)

    if (
        settings.support_api_key
        and isinstance(planner, OllamaPlanner)
        and planner_client is not None
    ):
        map_support(app, settings, planner_client, planner, slots)

    @app.get("/health/ready")
    async def ready() -> dict[str, str]:
        await projections.ready()
        await check_model()
        await planner.available()
        return {"status": "ready"}

    return app


def output(answer: Answer) -> AnswerOutput:
    return AnswerOutput(
        text=answer.text,
        scheduleDate=answer.schedule_date,
        sources=[
            SourceOutput(
                kind=s.kind,
                id=s.id,
                groupId=s.group_id,
                startsAt=s.starts_at,
                href=s.href,
                label=s.label,
            )
            for s in answer.sources
        ],
        intent=answer.intent,
    )


def create_app() -> FastAPI:
    settings = Settings.load()
    context_client = httpx.AsyncClient(follow_redirects=False, trust_env=False)
    projections: ReadyProjections | ContextProjections
    engine = None
    if settings.context_provider == "context":
        projections = ContextProjections(
            context_client,
            settings.context_url,
            settings.context_key,
            settings.context_timeout_seconds,
            settings.timezone,
        )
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
    sso_client = httpx.AsyncClient(follow_redirects=False, trust_env=False)
    model_client = httpx.AsyncClient(follow_redirects=False, trust_env=False)
    planner_client = httpx.AsyncClient(follow_redirects=False, trust_env=False)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            await sso_client.aclose()
            await model_client.aclose()
            await planner_client.aclose()
            await context_client.aclose()
            if engine is not None:
                await engine.dispose()

    ollama = OllamaPlanner(model_client, settings)
    return build_app(
        settings,
        SsoSessions(sso_client, settings.sso_url),
        projections,
        ollama,
        lambda: datetime.now(UTC),
        lifespan,
        planner_client,
        PlanningNlp(ollama),
    )
