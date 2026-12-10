"""Localized error envelope and Accept-Language helper."""

from __future__ import annotations

from fastapi import Request
from fastapi.responses import JSONResponse

from portal_service.domain.errors import Language, PortalError


def negotiate_language(accept_language: str | None) -> Language:
    """Resolve UI language ('ru' default, 'en' if en header matches)."""
    if accept_language and accept_language.lower().strip().startswith("en"):
        return "en"
    return "ru"


def error_response(request: Request, exc: PortalError) -> JSONResponse:
    """Build standard {code, message, requestId[, fields]} JSON error response."""
    lang = negotiate_language(request.headers.get("accept-language"))
    request_id = getattr(request.state, "request_id", "trace-unknown")
    payload: dict[str, object] = {
        "code": exc.code,
        "message": exc.localized(lang),
        "requestId": request_id,
    }
    if exc.fields is not None:
        payload["fields"] = exc.fields
    return JSONResponse(
        status_code=exc.status_code,
        content=payload,
        headers={"Cache-Control": "no-store", "Content-Language": lang},
    )
