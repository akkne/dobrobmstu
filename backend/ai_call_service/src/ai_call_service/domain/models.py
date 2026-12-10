from dataclasses import dataclass
from datetime import date, datetime
from enum import StrEnum
from typing import Literal


class Operation(StrEnum):
    NEXT_LESSON = "next_lesson"
    NEXT_LESSON_TEACHER = "next_lesson_teacher"
    SCHEDULE_ON_DATE = "schedule_on_date"
    LIBRARY_SEARCH = "library_search"
    WORKLOAD_PLAN = "workload_plan"
    CREATE_EVENT = "create_event"
    FEATURE_HELP = "feature_help"
    UNSUPPORTED = "unsupported"


@dataclass(frozen=True)
class Plan:
    operation: Operation
    day: date | None = None
    query: str | None = None


@dataclass(frozen=True)
class Lesson:
    id: str
    group_id: str
    title: str
    starts_at: datetime
    ends_at: datetime
    room: str | None
    teacher_id: str | None
    teacher_name: str | None = None


@dataclass(frozen=True)
class Teacher:
    id: str
    display_name: str


@dataclass(frozen=True)
class Snapshot:
    lessons: tuple[Lesson, ...]
    teachers: tuple[Teacher, ...]
    coverage_end: datetime
    group_name: str | None = None


@dataclass(frozen=True)
class Book:
    id: str
    title: str
    authors: tuple[str, ...]
    year: int | None
    isbn: str | None
    url: str


@dataclass(frozen=True)
class Source:
    kind: Literal["lesson", "teacher", "book", "planner"]
    id: str
    group_id: str | None
    starts_at: datetime | None = None
    href: str | None = None
    label: str | None = None


@dataclass(frozen=True)
class Answer:
    text: str
    sources: tuple[Source, ...] = ()
    action: None = None
    intent: Literal["workload_plan", "create_event", "feature_help"] | None = None
    schedule_date: date | None = None
