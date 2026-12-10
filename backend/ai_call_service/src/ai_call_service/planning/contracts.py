import re
from datetime import date, time
from typing import Annotated, Literal

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    WithJsonSchema,
    field_validator,
)

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
LocalClock = Annotated[
    time,
    WithJsonSchema({"type": "string", "pattern": r"^[0-2][0-9]:[0-5][0-9]:00$"}),
]


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class EventRequest(Contract):
    text: Text


class ProposalRequest(Contract):
    from_: AwareDatetime = Field(alias="from", strict=False)
    to: AwareDatetime = Field(strict=False)
    text: str = Field(default="", max_length=2000)

    @field_validator("from_", "to", mode="before")
    @classmethod
    def timestamp(cls, value: object) -> str:
        if not (
            isinstance(value, str)
            and re.fullmatch(
                r"\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,6})?)?(?:Z|[+-]\d\d:\d\d)", value
            )
        ):
            raise ValueError("Expected ISO 8601 timestamp with offset")
        return value


class RelativeDay(Contract):
    kind: Literal["days"]
    offset: int = Field(ge=0, le=366)


class Weekday(Contract):
    kind: Literal["weekday"]
    weekday: int = Field(ge=1, le=7)
    nextWeek: bool


class CalendarDay(Contract):
    kind: Literal["date"]
    date: date


class MonthDay(Contract):
    kind: Literal["monthDay"]
    month: int = Field(ge=1, le=12)
    day: int = Field(ge=1, le=31)


Day = Annotated[RelativeDay | Weekday | CalendarDay | MonthDay, Field(discriminator="kind")]


class ClockInterval(Contract):
    kind: Literal["range", "after", "before", "allDay"]
    date: Day
    start: LocalClock | None
    end: LocalClock | None


class EventDraft(Contract):
    title: Title | None
    description: str | None = Field(max_length=2000)
    locationText: str | None = Field(max_length=500)
    busy: bool | None
    kind: Literal["timed", "allDay"] | None
    date: Day | None
    start: LocalClock | None
    end: LocalClock | None
    durationMinutes: int | None = Field(ge=1, le=1440)
    timeZone: str | None = Field(max_length=100)
    dateEvidence: str | None = Field(max_length=160)
    startEvidence: str | None = Field(max_length=160)
    endEvidence: str | None = Field(max_length=160)
    allDayEvidence: str | None = Field(max_length=160)


class Due(Contract):
    date: Day
    time: LocalClock | None


class TaskDraft(Contract):
    title: Title
    estimatedMinutes: int | None = Field(ge=1, le=10080)
    priority: Literal["low", "normal", "high"]
    due: Due | None
    category: Literal["homework", "prep", "other"]
    subjectHint: str | None = Field(default=None, max_length=240)


class DailyLimit(Contract):
    date: Day | None
    minutes: int = Field(ge=0, le=1440)


class PlanDraft(Contract):
    newTasks: list[TaskDraft] = Field(max_length=10)
    existingTitles: list[Title] = Field(max_length=10)
    additionalBusyIntervals: list[ClockInterval] = Field(max_length=12)
    allowedWindows: list[ClockInterval] = Field(max_length=12)
    dailyLimits: list[DailyLimit] = Field(max_length=12)
    clarifications: list[Literal["tasks", "constraints", "dates"]] = Field(max_length=3)
