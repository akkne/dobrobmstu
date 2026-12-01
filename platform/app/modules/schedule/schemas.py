from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class GroupOut(BaseModel):
    id: str
    name: str


class PersonOut(BaseModel):
    id: str
    name: str
    role: str
    group_id: str | None


class BuildingOut(BaseModel):
    id: str
    name: str
    address: str


class FloorOut(BaseModel):
    id: str
    building_id: str
    number: int


class Geometry(BaseModel):
    x: float
    y: float
    width: float
    height: float


class RoomOut(BaseModel):
    id: str
    number: str
    floor_id: str

    capacity: int
    equipment: list[str]

    geometry: Geometry


class WeekOut(BaseModel):
    id: str
    number: int
    start: date
    parity: Literal["odd", "even"]


class LessonOut(BaseModel):
    id: str
    subject_id: str
    teacher_id: str
    room_id: str
    week_id: str

    starts_at: datetime
    ends_at: datetime

    kind: Literal["lecture", "practice", "lab"]
    status: Literal["scheduled", "cancelled", "moved"]

    version: int
    changes: list[dict[str, Any]]
    group_ids: list[str]


class ReservationOut(BaseModel):
    id: str
    room_id: str

    starts_at: datetime
    ends_at: datetime


class MapNode(BaseModel):
    id: str

    kind: Literal["room", "corridor", "stairs"]
    floor_id: str
    room_id: str | None = None
    x: float
    y: float


class MapEdge(BaseModel):
    from_: str = Field(alias="from")
    to: str
    weight: float

    kind: str


class FloorPlan(BaseModel):
    floor: FloorOut
    rooms: list[RoomOut]


class CampusOut(BaseModel):
    version: str
    directed: bool
    units: str

    nodes: list[MapNode]
    edges: list[MapEdge]

    plans: list[FloorPlan]
