from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.infrastructure.common import Input


class ServiceOut(BaseModel):
    id: str
    name: str
    description: str


class HistoryItem(BaseModel):
    status: str
    at: datetime
    actor: str


class TicketOut(BaseModel):
    id: str
    owner_id: str
    service_id: str
    room_id: str | None

    text: str

    status: Literal["open", "in_progress", "resolved", "closed"]
    version: int
    created_at: datetime

    history: list[HistoryItem]
    event_id: str | None = None


class TicketIn(Input):
    service_id: str
    room_id: str | None = None

    text: str = Field(min_length=1, max_length=10000)


class Status(Input):
    status: Literal["open", "in_progress", "resolved", "closed"]
