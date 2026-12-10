"""Typed domain errors mapped to localized HTTP responses."""

from __future__ import annotations

from typing import Literal

Language = Literal["ru", "en"]


class PortalError(Exception):
    """Base domain error carrying HTTP status, machine code, and RU/EN copy."""

    def __init__(
        self,
        status_code: int,
        code: str,
        message_ru: str,
        message_en: str,
        fields: dict[str, str] | None = None,
    ) -> None:
        super().__init__(message_en)
        self.status_code = status_code
        self.code = code
        self.message_ru = message_ru
        self.message_en = message_en
        self.fields = fields

    def localized(self, lang: Language) -> str:
        """Return localized message for ru or en."""
        return self.message_en if lang == "en" else self.message_ru


class ValidationError(PortalError):
    """400 invalid input."""

    def __init__(self, message_ru: str, message_en: str, code: str = "invalid_input") -> None:
        super().__init__(400, code, message_ru, message_en)


class UnauthorizedError(PortalError):
    """401 missing or invalid session."""

    def __init__(
        self,
        message_ru: str = "Требуется действующая сессия.",
        message_en: str = "An active session is required.",
    ) -> None:
        super().__init__(401, "unauthorized", message_ru, message_en)


class ForbiddenError(PortalError):
    """403 insufficient permissions for operation or target object."""

    def __init__(
        self,
        message_ru: str = "Действие недоступно для вашей роли.",
        message_en: str = "This action is not permitted for your role.",
    ) -> None:
        super().__init__(403, "forbidden", message_ru, message_en)


class NotFoundError(PortalError):
    """404 missing or hidden resource."""

    def __init__(
        self,
        message_ru: str = "Объект не найден или недоступен.",
        message_en: str = "The requested resource was not found.",
    ) -> None:
        super().__init__(404, "not_found", message_ru, message_en)


class ConflictError(PortalError):
    """409 conflict, stale revision, idempotency mismatch, or slot collision."""

    def __init__(
        self,
        code: str,
        message_ru: str,
        message_en: str,
        fields: dict[str, str] | None = None,
    ) -> None:
        super().__init__(409, code, message_ru, message_en, fields=fields)


class UpstreamUnavailableError(PortalError):
    """503 dependency unavailable."""

    def __init__(
        self,
        code: str = "sso_unavailable",
        message_ru: str = "Сервис проверки сессии временно недоступен.",
        message_en: str = "The identity service is temporarily unavailable.",
    ) -> None:
        super().__init__(503, code, message_ru, message_en)
