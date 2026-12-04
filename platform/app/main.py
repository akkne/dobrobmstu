from pathlib import Path

from fastapi import Depends, FastAPI
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.infrastructure.database import Session
from app.infrastructure.faults import FaultMiddleware
from app.infrastructure.idempotency import write_headers
from app.infrastructure.webhooks import router as webhooks
from app.modules.auth.routes import router as auth
from app.modules.bookings.routes import router as bookings
from app.modules.documents.routes import router as documents
from app.modules.messenger.routes import router as messenger
from app.modules.schedule.routes import router as schedule
from app.modules.tickets.routes import router as tickets

app = FastAPI(
    title="Волга.ТОП: внешние университетские системы",
    version="1.1.0",
    docs_url=None,
    redoc_url=None,
)

for router in (auth, schedule, bookings, tickets, messenger, documents, webhooks):
    app.include_router(
        router,
        responses={
            code: {"description": description}
            for code, description in {
                401: "Токен отсутствует, недействителен или истек",
                403: "Недостаточно прав",
                404: "Объект не найден",
                409: "Конфликт состояния, версии или ключа идемпотентности",
                500: "Ошибка сервера или управляемый сбой",
                503: "Временная недоступность",
                504: "Управляемая потеря ответа после commit",
            }.items()
        },
        dependencies=[Depends(write_headers)] if router not in (auth, schedule) else [],
    )

app.add_middleware(FaultMiddleware)
app.mount(
    "/docs-assets",
    StaticFiles(directory=Path(__file__).parent / "static"),
    name="docs-assets",
)
app.mount(
    "/portal",
    StaticFiles(directory=Path(__file__).parent / "portal", html=True),
    name="portal",
)


@app.get("/health", tags=["health"])
async def health() -> dict:
    async with Session() as session:
        await session.execute(text("SELECT 1"))

    return {"status": "ok"}


@app.get("/docs", include_in_schema=False)
async def docs() -> HTMLResponse:
    return get_swagger_ui_html(
        openapi_url="/openapi.json",
        title=f"{app.title} - Swagger UI",
        swagger_js_url="/docs-assets/swagger-ui-bundle.js",
        swagger_css_url="/docs-assets/swagger-ui.css",
        swagger_favicon_url="data:,",
        swagger_ui_parameters={"validatorUrl": None},
    )
