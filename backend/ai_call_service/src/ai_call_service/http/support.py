import hmac
from typing import Annotated, Literal

import httpx
from fastapi import FastAPI, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from ai_call_service.domain.errors import ServiceError
from ai_call_service.http.request_slots import RequestSlots
from ai_call_service.infrastructure.ollama import OllamaPlanner
from ai_call_service.infrastructure.settings import Settings

SupportService = Literal["academic", "it", "facilities", "library"]

FALLBACKS: dict[SupportService, tuple[str, str]] = {
    "academic": (
        (
            "Учебный офис уточнит обстоятельства, проверит действующий порядок и подскажет, "
            "кто может решить вопрос."
        ),
        (
            "The academic office will review the details, check the applicable procedure "
            "and identify who can resolve the issue."
        ),
    ),
    "it": (
        (
            "ИТ-поддержка уточнит, какая система затронута, проверит симптомы и определит "
            "следующие шаги."
        ),
        (
            "IT support will identify the affected system, check the symptoms and determine "
            "the next steps."
        ),
    ),
    "facilities": (
        (
            "Служба эксплуатации уточнит, где возникла проблема, проверит состояние помещения "
            "и при необходимости подключит профильного специалиста."
        ),
        (
            "Facilities will confirm the location, check the condition of the room and involve "
            "a specialist if needed."
        ),
    ),
    "library": (
        (
            "Библиотека уточнит, о каком ресурсе или услуге идёт речь, проверит условия доступа "
            "и подскажет следующие шаги."
        ),
        (
            "The library will identify the resource or service, check the conditions of access "
            "and explain the next steps."
        ),
    ),
}


class AdviceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    service: SupportService
    description: Annotated[str, Field(min_length=1, max_length=400)]


class AdviceResponse(BaseModel):
    textRu: str
    textEn: str
    documentId: str | None = None
    documentVersion: str | None = None
    titleRu: str | None = None
    titleEn: str | None = None


class SupportDocument(BaseModel):
    id: Annotated[str, Field(pattern=r"^[a-z0-9-]{1,80}$")]
    version: Annotated[str, Field(pattern=r"^[a-zA-Z0-9._-]{1,40}$")]
    service: SupportService
    titleRu: Annotated[str, Field(min_length=1, max_length=160)]
    titleEn: Annotated[str, Field(min_length=1, max_length=160)]
    textRu: Annotated[str, Field(min_length=1, max_length=2000)]
    textEn: Annotated[str, Field(min_length=1, max_length=2000)]


class Catalog(BaseModel):
    documents: Annotated[list[SupportDocument], Field(min_length=1, max_length=12)]


async def load_catalog(
    client: httpx.AsyncClient, settings: Settings, service: SupportService
) -> list[SupportDocument]:
    try:
        async with client.stream(
            "GET",
            f"{settings.support_context_url}/internal/v1/context/support-documents/{service}",
            headers={"X-Support-Documents-Key": settings.support_context_key},
            timeout=5,
        ) as response:
            response.raise_for_status()
            content = bytearray()
            async for chunk in response.aiter_bytes():
                content.extend(chunk)
                if len(content) > 65_536:
                    raise ValueError
        documents = Catalog.model_validate_json(content).documents
        if any(doc.service != service for doc in documents) or len(
            {d.id for d in documents}
        ) != len(documents):
            raise ValueError
        return documents
    except (httpx.HTTPError, ValueError, ValidationError):
        raise ServiceError("support_context_unavailable") from None


def map_support(
    app: FastAPI,
    settings: Settings,
    client: httpx.AsyncClient,
    ollama: OllamaPlanner,
    slots: RequestSlots,
) -> None:
    @app.post("/internal/v1/support/advice", response_model=AdviceResponse)
    async def support_advice(body: AdviceRequest, request: Request) -> AdviceResponse:
        supplied = request.headers.getlist("X-Support-Key")
        if len(supplied) != 1 or not hmac.compare_digest(
            supplied[0].encode("utf-8"), settings.support_api_key.encode("utf-8")
        ):
            raise ServiceError("unauthorized", 401)

        documents = await load_catalog(client, settings, body.service)
        async with slots.acquire():
            await ollama.metadata()
            selected = await ollama.select_support_document(
                body.description, {d.id: (d.titleRu, d.titleEn) for d in documents}
            )
        if selected is None:
            ru, en = FALLBACKS[body.service]
            return AdviceResponse(textRu=ru, textEn=en)
        document = next(doc for doc in documents if doc.id == selected)
        return AdviceResponse(
            textRu=document.textRu,
            textEn=document.textEn,
            documentId=document.id,
            documentVersion=document.version,
            titleRu=document.titleRu,
            titleEn=document.titleEn,
        )
