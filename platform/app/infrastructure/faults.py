import asyncio
import hashlib
from typing import Literal, Self

from fastapi import Request
from pydantic import Field, model_validator
from sqlalchemy import select
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import JSONResponse, Response

from app.infrastructure.common import Input
from app.infrastructure.database import Session
from app.infrastructure.models import Fault


class FaultIn(Input):
    service: Literal[
        "auth",
        "schedule",
        "bookings",
        "tickets",
        "messenger",
        "documents",
        "webhook",
    ]
    method: Literal["GET", "POST", "PUT", "PATCH", "DELETE"] | None = None
    operation: str | None = Field(default=None, max_length=300)

    stage: Literal["before", "after"] = "before"
    action: Literal[
        "500",
        "503",
        "delay",
        "lose_response",
        "duplicate_webhook",
        "reverse_webhooks",
    ]

    count: int = Field(default=1, ge=1, le=100000)
    delay_ms: int = Field(default=100, ge=0, le=30000)

    probability: float = Field(default=1.0, gt=0, le=1)
    seed: int = 42

    @model_validator(mode="after")
    def valid(self) -> Self:
        if self.action == "lose_response" and (
            self.stage != "after"
            or self.method not in ("POST", "PUT", "PATCH", "DELETE")
        ):
            raise ValueError("lose_response требует stage=after и явного метода записи")

        if (
            self.action in ("duplicate_webhook", "reverse_webhooks")
            and self.service != "webhook"
        ):
            raise ValueError("Сбой доставки требует service=webhook")

        if self.service == "webhook" and self.stage != "before":
            raise ValueError("Сбои webhook применяются перед отправкой")

        return self


async def take_fault(
    service: str,
    method: str,
    operation: str,
    stage: str,
) -> dict | None:
    async with Session.begin() as session:
        query = (
            select(Fault)
            .where(
                Fault.remaining > 0,
            )
            .order_by(
                Fault.order,
                Fault.id,
            )
            .with_for_update()
        )

        records = await session.scalars(query)

        rules = records.all()

        for rule in rules:
            cfg = rule.config

            if cfg["service"] != service or cfg["stage"] != stage:
                continue

            if cfg["method"] and cfg["method"] != method:
                continue

            if cfg["operation"] and cfg["operation"] != operation:
                continue

            rule.counter += 1
            digest = hashlib.sha256(f"{cfg['seed']}:{rule.counter}".encode()).digest()
            sample = int.from_bytes(digest[:8]) / 2**64

            if sample < cfg["probability"]:
                rule.remaining -= 1

                return cfg

    return None


class FaultMiddleware(BaseHTTPMiddleware):
    async def dispatch(
        self,
        request: Request,
        call_next: RequestResponseEndpoint,
    ) -> Response:
        service = request.url.path.strip("/").split("/")[0]

        if service not in {
            "auth",
            "schedule",
            "bookings",
            "tickets",
            "messenger",
            "documents",
        }:
            return await call_next(request)

        before = await take_fault(service, request.method, request.url.path, "before")

        if before:
            if before["action"] == "delay":
                await asyncio.sleep(before["delay_ms"] / 1000)
            elif before["action"] in ("500", "503"):
                return JSONResponse(
                    {"error": "simulated_failure", "stage": "before"},
                    status_code=int(before["action"]),
                )

        response = await call_next(request)

        if response.status_code < 300:
            after = await take_fault(service, request.method, request.url.path, "after")

            if after:
                if after["action"] == "delay":
                    await asyncio.sleep(after["delay_ms"] / 1000)
                elif after["action"] in ("500", "503", "lose_response"):
                    if after["action"] == "lose_response":
                        code = 504
                    else:
                        code = int(after["action"])

                    return JSONResponse(
                        {
                            "error": "simulated_response_loss"
                            if code == 504
                            else "simulated_failure",
                            "stage": "after",
                        },
                        status_code=code,
                    )

        return response
