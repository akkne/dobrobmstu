"""Domain dataclasses for academic directory, schedule, planner, messenger, and assistant."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

Role = Literal["student", "teacher", "lead", "admin"]
LessonKind = Literal["lecture", "seminar", "practice"]
LessonStatus = Literal["scheduled", "moved", "cancelled"]
BookingKind = Literal["booking", "transfer"]
BookingStatus = Literal["pending", "approved", "rejected", "cancelled", "conflict"]
TaskStatus = Literal["todo", "inProgress", "done"]
TaskPriority = Literal["high", "normal", "low"]
TaskCategory = Literal["homework", "prep", "other"]


@dataclass(frozen=True)
class Caller:
    """Authenticated SSO user."""

    id: str
    email: str
    display_name: str
    role: Role
    lead_group_id: str | None = None


@dataclass(frozen=True)
class GroupInfo:
    """Study group descriptor."""

    id: str
    name: str
    program: str
    faculty: str
    source_url: str | None = None


@dataclass(frozen=True)
class LessonRecord:
    """Concrete scheduled class occurrence in ISO 8601 +03:00."""

    id: str
    group_id: str
    title: str
    starts_at: str
    ends_at: str
    kind: LessonKind
    room: str | None
    room_id: str | None
    teacher: str | None
    topic: str | None
    status: LessonStatus = "scheduled"
    previous_time: str | None = None


@dataclass(frozen=True)
class RoomInfo:
    """Campus classroom metadata."""

    id: str
    label: str
    building_ru: str
    building_en: str
    capacity: int
    equipment: tuple[str, ...]
    accessible: bool


@dataclass(frozen=True)
class TeacherInfo:
    """Instructor summary derived from schedule & directory."""

    id: str
    display_name: str
    department: str
    disciplines: tuple[str, ...]
    office_room_id: str | None


@dataclass(frozen=True)
class BookingRequestRecord:
    """Room booking or lesson transfer request."""

    id: str
    author_user_id: str
    author_name: str
    kind: BookingKind
    room_id: str
    title: str
    starts_at: str
    ends_at: str
    lesson_id: str | None
    status: BookingStatus
    revision: int
    decision_reason: str | None
    created_at: str
    updated_at: str


@dataclass(frozen=True)
class PersonalTaskRecord:
    """Student personal or study task."""

    id: str
    owner_user_id: str
    title: str
    description: str
    due_date: str | None
    minutes: int
    priority: TaskPriority
    category: TaskCategory
    subject: str | None
    owner_group: str | None
    status: TaskStatus
    done: bool
    reminder_enabled: bool
    reminder_offset_minutes: int | None
    revision: int
    created_at: str
    updated_at: str


@dataclass(frozen=True)
class PersonalEventRecord:
    """Personal or group calendar event."""

    id: str
    owner_user_id: str
    title: str
    day: str
    start_time: str
    end_time: str
    kind: Literal["personal", "groupEvent"]
    group_id: str | None
    busy: bool
    revision: int


@dataclass(frozen=True)
class StudyBlockRecord:
    """Confirmed preparation study block in calendar."""

    id: str
    owner_user_id: str
    task_id: str
    task_title: str
    day: str
    start_minute: int
    end_minute: int
    origin: Literal["manual", "proposal"]
    proposal_id: str | None
    revision: int


@dataclass(frozen=True)
class PlannerPreferencesRecord:
    """User preferred study hours and weekend toggle."""

    user_id: str
    start_time: str
    end_time: str
    weekends: bool
    time_zone: str
    revision: int


@dataclass(frozen=True)
class PlanProposalItem:
    """Single suggested study slot inside a proposal."""

    item_id: str
    task_id: str
    task_title: str
    day: str
    start_minute: int
    end_minute: int


@dataclass(frozen=True)
class PlanUnscheduledItem:
    """Task minutes that could not fit before due date."""

    task_id: str
    task_title: str
    minutes: int


@dataclass(frozen=True)
class PlanProposalRecord:
    """Saved plan proposal awaiting confirmation."""

    id: str
    owner_user_id: str
    items: tuple[PlanProposalItem, ...]
    unscheduled: tuple[PlanUnscheduledItem, ...]
    status: Literal["draft", "confirmed"]
    revision: int
    created_at: str


@dataclass(frozen=True)
class NoteRecord:
    """Personal note."""

    id: str
    owner_user_id: str
    title: str
    subtitle: str
    text: str
    date: str
    saved: bool
    revision: int


@dataclass(frozen=True)
class MessageRecord:
    """Messenger message."""

    id: str
    conversation_id: str
    seq: int
    client_message_id: str
    author_user_id: str
    author_name: str
    text: str
    sent_at: str
    own: bool = False
    attachment_name: str | None = None


@dataclass(frozen=True)
class ConversationRecord:
    """Messenger conversation thread."""

    id: str
    title_ru: str
    title_en: str
    initials_ru: str
    initials_en: str
    unread: bool
    last_preview_ru: str
    last_preview_en: str
    last_time_ru: str
    last_time_en: str


@dataclass(frozen=True)
class TicketRecord:
    """Support request ticket."""

    id: str
    author_user_id: str
    service: str
    location: str
    description: str
    status: Literal["pending", "in_progress", "resolved"]
    created_at: str
    revision: int


@dataclass(frozen=True)
class RetakeSlot:
    """Published retake slot."""

    id: str
    title: str
    day: str
    start_time: str
    end_time: str
    room_id: str


@dataclass(frozen=True)
class RetakeRequestRecord:
    """Student retake application."""

    id: str
    author_user_id: str
    slot_id: str
    group_id: str
    status: Literal["pending", "approved", "rejected"]
    revision: int


@dataclass(frozen=True)
class GroupPostRecord:
    """Group announcement published by a group representative."""

    id: str
    group_id: str
    author_user_id: str
    title: str
    created_at: str


@dataclass(frozen=True)
class MeetingRecord:
    """Teacher online meeting state attached to an online lesson."""

    lesson_id: str
    url: str
    started: bool
    updated_at: str


@dataclass(frozen=True)
class NewsItem:
    """Public university news item."""

    id: str
    title_ru: str
    title_en: str
    body_ru: str
    body_en: str
    published_at: str


@dataclass(frozen=True)
class GradeRecord:
    """Student grade record."""

    grade_id: str
    offering_id: str
    subject: str
    assessment_id: str
    value: str
    scale: str
    assessed_at: str


@dataclass(frozen=True)
class TeamProfile:
    """Student team-search entry."""

    id: str
    name_ru: str
    name_en: str
    project_ru: str
    project_en: str
    skill_ru: str
    skill_en: str
    interest_ru: str
    interest_en: str
    field_ru: str
    field_en: str


@dataclass(frozen=True)
class AssistantSource:
    """Grounded citation for an assistant response."""

    kind: str
    id: str
    group_id: str | None = None
    starts_at: str | None = None
    label: str | None = None


@dataclass(frozen=True)
class AssistantAction:
    """Explicit confirmation draft action (never auto-executed)."""

    kind: Literal["create_ticket"]
    service: str
    location: str
    description: str


@dataclass(frozen=True)
class AssistantResponse:
    """Assistant reply payload matching docs/api-schema.md."""

    text: str
    sources: tuple[AssistantSource, ...] = field(default_factory=tuple)
    action: AssistantAction | None = None
