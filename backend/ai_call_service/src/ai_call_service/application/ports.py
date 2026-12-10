from datetime import datetime
from typing import Protocol
from uuid import UUID

from ai_call_service.domain.models import Book, Plan, Snapshot


class Sessions(Protocol):
    async def authenticate(self, authorization: str | None, cookie: str | None) -> UUID: ...


class Planner(Protocol):
    async def plan(self, question: str, now: datetime, language: str) -> Plan: ...

    async def check(self) -> None: ...

    async def available(self) -> None: ...


class Projections(Protocol):
    async def authorize(self, user_id: UUID, group_id: str, now: datetime) -> None: ...

    async def read(self, user_id: UUID, group_id: str, plan: Plan, now: datetime) -> Snapshot: ...


class ReadyProjections(Projections, Protocol):
    async def ready(self) -> None: ...


class Library(Protocol):
    async def search_library(self, query: str) -> tuple[Book, ...]: ...
