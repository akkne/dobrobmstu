"""Strict Pydantic request schemas for portal_service HTTP API."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class StrictModel(BaseModel):
    """Base input model rejecting unknown fields."""

    model_config = ConfigDict(extra="forbid")


class StudyGroupLookup(StrictModel):
    group: str = Field(min_length=1, max_length=128)


class GroupSelectionInput(StrictModel):
    """Select active group."""

    groupId: str = Field(min_length=1, max_length=128)


class BookingRequestInput(StrictModel):
    """Create room booking or transfer request."""

    kind: Literal["booking", "transfer"] = "booking"
    roomId: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=160)
    startsAt: str = Field(min_length=1, max_length=64)
    endsAt: str = Field(min_length=1, max_length=64)
    lessonId: str | None = Field(default=None, max_length=128)


class BookingDecisionInput(StrictModel):
    """Admin decision on booking request."""

    decision: Literal["approve", "reject"]
    revision: int = Field(ge=1)


class BookingCancelInput(StrictModel):
    """Author cancellation of booking request."""

    revision: int = Field(ge=1)


class TaskCreateInput(StrictModel):
    """Create personal or group task."""

    title: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=160)
    dueDate: str | None = Field(default=None, max_length=32)
    minutes: int = Field(default=30, ge=5, le=480)
    priority: Literal["high", "normal", "low"] = "normal"
    category: Literal["homework", "prep", "other"] = "other"
    subject: str | None = Field(default=None, max_length=150)
    ownerGroup: str | None = Field(default=None, max_length=128)


class TaskPatchInput(StrictModel):
    """Update task fields or toggle done."""

    revision: int | None = Field(default=None, ge=1)
    title: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=160)
    dueDate: str | None = Field(default=None, max_length=32)
    clearDue: bool = False
    minutes: int | None = Field(default=None, ge=5, le=480)
    priority: Literal["high", "normal", "low"] | None = None
    category: Literal["homework", "prep", "other"] | None = None
    subject: str | None = Field(default=None, max_length=150)
    done: bool | None = None


class TaskReminderInput(StrictModel):
    """Configure task reminder."""

    enabled: bool
    offsetMinutes: int | None = Field(default=None, ge=0, le=10080)


class EventCreateInput(StrictModel):
    """Create personal or group event."""

    title: str = Field(min_length=1, max_length=100)
    day: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    start: str = Field(pattern=r"^\d{2}:\d{2}$")
    end: str = Field(pattern=r"^\d{2}:\d{2}$")
    kind: Literal["personal", "groupEvent"] = "personal"
    groupId: str | None = Field(default=None, max_length=128)
    busy: bool = True


class PreferencesInput(StrictModel):
    """Save planner preferences."""

    startTime: str = Field(pattern=r"^\d{2}:\d{2}$")
    endTime: str = Field(pattern=r"^\d{2}:\d{2}$")
    weekends: bool = True
    timeZone: str = Field(default="Europe/Moscow", min_length=1, max_length=64)


class ProposalCreateInput(StrictModel):
    """Request study plan calculation."""

    groupId: str | None = Field(default=None, max_length=128)


class ProposalConfirmInput(StrictModel):
    """Confirm suggested study blocks."""

    revision: int = Field(ge=1)
    itemIds: list[str] = Field(default_factory=list, max_length=200)


class AssistantQuestionInput(StrictModel):
    """Assistant Q&A request matching docs/api-schema.md."""

    question: str = Field(min_length=1, max_length=2000)
    groupId: str | None = Field(default=None, min_length=1, max_length=128)


class NoteCreateInput(StrictModel):
    """Create personal note."""

    title: str = Field(min_length=1, max_length=100)
    subtitle: str = Field(default="", max_length=140)
    text: str = Field(min_length=1, max_length=1000)


class NotePatchInput(StrictModel):
    """Update personal note."""

    title: str | None = Field(default=None, min_length=1, max_length=100)
    subtitle: str | None = Field(default=None, max_length=140)
    text: str | None = Field(default=None, min_length=1, max_length=1000)
    saved: bool | None = None


class MessageSendInput(StrictModel):
    """Send messenger message."""

    text: str = Field(default="", max_length=2000)
    attachmentName: str | None = Field(default=None, max_length=255)
    attachmentBase64: str | None = Field(default=None, max_length=349528)


class DirectConversationInput(StrictModel):
    """Open or reuse a direct conversation with peer card metadata."""

    peerId: str = Field(min_length=1, max_length=128)
    fullName: str = Field(min_length=1, max_length=120)
    role: Literal["student", "lead", "teacher", "admin", "service"] = "student"
    groupId: str | None = Field(default=None, max_length=128)
    groupName: str | None = Field(default=None, max_length=128)
    leadGroupId: str | None = Field(default=None, max_length=128)
    studyMode: Literal["fullTime", "partTime", "correspondence"] | None = None
    faculty: str | None = Field(default=None, max_length=160)
    department: str | None = Field(default=None, max_length=160)
    officeRoom: str | None = Field(default=None, max_length=64)
    disciplines: list[str] = Field(default_factory=list, max_length=20)
    contactEmail: str | None = Field(default=None, max_length=254)
    avatar: str | None = Field(default=None, max_length=350000)
    scheduleTeacherId: str | None = Field(default=None, max_length=128)


class TicketCreateInput(StrictModel):
    """Create university service ticket."""

    service: str = Field(min_length=1, max_length=120)
    location: str = Field(min_length=1, max_length=160)
    description: str = Field(min_length=1, max_length=1000)


class RetakeRequestCreateInput(StrictModel):
    """Submit retake application."""

    slotId: str = Field(min_length=1, max_length=64)
    groupId: str = Field(min_length=1, max_length=128)


class RetakeDecisionInput(StrictModel):
    """Approve or reject retake request."""

    decision: Literal["approve", "reject"]


class GroupPostCreateInput(StrictModel):
    """Publish group announcement."""

    groupId: str = Field(min_length=1, max_length=128)
    title: str = Field(min_length=1, max_length=240)


class MeetingUpsertInput(StrictModel):
    """Create or update online lesson meeting URL."""

    url: str = Field(default="", max_length=500)


class MeetingStateInput(StrictModel):
    """Toggle online lesson meeting active state."""

    started: bool
