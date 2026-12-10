from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class QuestionInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    previousScheduleDate: date | None = None
    question: str = Field(min_length=1, max_length=2000)
    groupId: str | None = Field(default=None, min_length=1, max_length=128)


class SourceOutput(BaseModel):
    kind: Literal["lesson", "teacher", "book", "planner"]
    id: str
    groupId: str | None
    startsAt: datetime | None = None
    href: str | None = None
    label: str | None = None


class AnswerOutput(BaseModel):
    text: str
    sources: list[SourceOutput]
    action: None = None
    intent: Literal["workload_plan", "create_event", "feature_help"] | None = None
    scheduleDate: date | None = None
