"""Application ports defining identity, catalog, repository, and clock contracts."""

from __future__ import annotations

from datetime import datetime
from typing import Protocol

from portal_service.domain.models import (
    BookingKind,
    BookingRequestRecord,
    Caller,
    ConversationRecord,
    GroupInfo,
    GroupPostRecord,
    LessonRecord,
    MeetingRecord,
    MessageRecord,
    NewsItem,
    NoteRecord,
    PersonalEventRecord,
    PersonalTaskRecord,
    PlannerPreferencesRecord,
    PlanProposalItem,
    PlanProposalRecord,
    PlanUnscheduledItem,
    RetakeRequestRecord,
    RetakeSlot,
    RoomInfo,
    StudyBlockRecord,
    TaskCategory,
    TaskPriority,
    TaskStatus,
    TeacherInfo,
    TeamProfile,
    TicketRecord,
)


class Clock(Protocol):
    """Provides current portal time."""

    def now(self) -> datetime:
        """Return timezone-aware current datetime."""
        ...


class IdentityClient(Protocol):
    """Validates caller session against SSO."""

    async def authenticate(self, authorization: str | None, cookie_sso: str | None) -> Caller:
        """Return authenticated caller or raise UnauthorizedError / UpstreamUnavailableError."""
        ...


class ScheduleCatalog(Protocol):
    """Provides read-only academic directory and timetable records."""

    def list_groups(self, query: str | None = None, limit: int = 50) -> list[GroupInfo]:
        """List available study groups filtered by query."""
        ...

    def resolve_group(self, name: str) -> GroupInfo | None:
        """Resolve a typed name to an unambiguous canonical group."""
        ...

    def get_group(self, group_id: str) -> GroupInfo | None:
        """Return group by id or name."""
        ...

    def get_lessons(
        self, group_id: str, range_from: datetime, range_to: datetime
    ) -> list[LessonRecord]:
        """Return lessons for a group inside [range_from, range_to)."""
        ...

    def get_lesson_by_id(self, lesson_id: str) -> LessonRecord | None:
        """Look up a specific lesson occurrence."""
        ...

    def list_rooms(self) -> list[RoomInfo]:
        """Return all known campus rooms."""
        ...

    def get_room(self, room_id: str) -> RoomInfo | None:
        """Return room by id."""
        ...

    def list_room_lessons(self, room_id: str, day_iso: str) -> list[LessonRecord]:
        """Return scheduled non-cancelled lessons occupying room_id on day_iso."""
        ...

    def list_teachers(self, query: str | None = None) -> list[TeacherInfo]:
        """List known teachers filtered by optional query."""
        ...

    def get_teacher(self, teacher_id: str) -> TeacherInfo | None:
        """Return teacher details."""
        ...

    def list_retake_slots(self, group_id: str) -> list[RetakeSlot]:
        """List retake slots."""
        ...

    def list_teams(self) -> list[TeamProfile]:
        """List student team profiles."""
        ...

    def list_news(self) -> list[NewsItem]:
        """List published news items."""
        ...

    def get_news(self, news_id: str) -> NewsItem | None:
        """Return single published news item."""
        ...


class PortalRepository(Protocol):
    """Persistent store for planner, bookings, notes, messages, tickets, and workspace state."""

    def get_selected_group(self, user_id: str) -> str | None:
        """Get user's currently selected group id."""
        ...

    def set_selected_group(self, user_id: str, group_id: str) -> None:
        """Persist user's selected group id."""
        ...

    def list_tasks(
        self, user_id: str, status: TaskStatus | None = None
    ) -> list[PersonalTaskRecord]:
        """List personal and visible group tasks."""
        ...

    def create_task(
        self,
        *,
        user_id: str,
        title: str,
        description: str,
        due_date: str | None,
        minutes: int,
        priority: TaskPriority,
        category: TaskCategory,
        subject: str | None,
        owner_group: str | None,
        now_iso: str,
    ) -> PersonalTaskRecord:
        """Create a new task."""
        ...

    def get_task(self, task_id: str) -> PersonalTaskRecord | None:
        """Read a task by id."""
        ...

    def update_task(
        self,
        *,
        task_id: str,
        user_id: str,
        revision: int | None,
        title: str | None,
        description: str | None,
        due_date: str | None,
        clear_due: bool,
        minutes: int | None,
        priority: TaskPriority | None,
        category: TaskCategory | None,
        subject: str | None,
        done: bool | None,
        reminder_enabled: bool | None,
        reminder_offset_minutes: int | None,
        now_iso: str,
    ) -> PersonalTaskRecord:
        """Update task fields and optionally toggle completion."""
        ...

    def delete_task(self, task_id: str, user_id: str) -> None:
        """Delete task and its linked study blocks."""
        ...

    def list_events(self, user_id: str, group_id: str | None = None) -> list[PersonalEventRecord]:
        """List personal events owned by user plus group events."""
        ...

    def create_event(
        self,
        *,
        user_id: str,
        title: str,
        day: str,
        start_time: str,
        end_time: str,
        kind: str,
        group_id: str | None,
        busy: bool,
    ) -> PersonalEventRecord:
        """Create personal or group event."""
        ...

    def delete_event(self, event_id: str, user_id: str) -> None:
        """Delete personal event."""
        ...

    def get_preferences(self, user_id: str) -> PlannerPreferencesRecord:
        """Read user planner preferences (or defaults)."""
        ...

    def save_preferences(
        self,
        *,
        user_id: str,
        start_time: str,
        end_time: str,
        weekends: bool,
        time_zone: str,
    ) -> PlannerPreferencesRecord:
        """Upsert user planner preferences."""
        ...

    def list_study_blocks(self, user_id: str) -> list[StudyBlockRecord]:
        """List user's confirmed study blocks."""
        ...

    def delete_study_block(self, block_id: str, user_id: str) -> None:
        """Remove a confirmed study block."""
        ...

    def replace_proposal_study_blocks(self, user_id: str) -> None:
        """Clear previously confirmed proposal study blocks for user."""
        ...

    def save_proposal(
        self,
        *,
        user_id: str,
        items: tuple[PlanProposalItem, ...],
        unscheduled: tuple[PlanUnscheduledItem, ...],
        now_iso: str,
    ) -> PlanProposalRecord:
        """Persist generated proposal draft."""
        ...

    def confirm_proposal(
        self,
        *,
        proposal_id: str,
        user_id: str,
        revision: int,
        item_ids: list[str],
        idempotency_key: str | None,
    ) -> list[StudyBlockRecord]:
        """Confirm proposal items atomically with idempotency and revision check."""
        ...

    def list_bookings(self, user_id: str, role: str) -> list[BookingRequestRecord]:
        """List booking requests visible to user or admin."""
        ...

    def get_booking(self, request_id: str) -> BookingRequestRecord | None:
        """Fetch single booking request."""
        ...

    def list_approved_bookings_for_room(
        self, room_id: str, day_iso: str
    ) -> list[BookingRequestRecord]:
        """Return approved bookings for room_id overlapping day_iso."""
        ...

    def create_booking(
        self,
        *,
        user_id: str,
        author_name: str,
        kind: BookingKind,
        room_id: str,
        title: str,
        starts_at: str,
        ends_at: str,
        lesson_id: str | None,
        idempotency_key: str | None,
        now_iso: str,
    ) -> tuple[BookingRequestRecord, bool]:
        """Create booking request atomically with Idempotency-Key. Returns (record, created_new)."""
        ...

    def decide_booking(
        self,
        *,
        request_id: str,
        decision: str,
        revision: int,
        idempotency_key: str | None,
        actor_user_id: str,
        catalog_conflicts_fn: object,
        now_iso: str,
    ) -> BookingRequestRecord:
        """Approve or reject a booking request atomically inside BEGIN IMMEDIATE."""
        ...

    def cancel_booking(
        self,
        *,
        request_id: str,
        user_id: str,
        revision: int,
        idempotency_key: str | None,
        now_iso: str,
    ) -> BookingRequestRecord:
        """Cancel pending booking request by its author."""
        ...

    def list_notes(self, user_id: str) -> list[NoteRecord]:
        """List user's notes."""
        ...

    def create_note(
        self, *, user_id: str, title: str, subtitle: str, text: str, date_iso: str
    ) -> NoteRecord:
        """Create note."""
        ...

    def update_note(
        self,
        *,
        note_id: str,
        user_id: str,
        title: str | None,
        subtitle: str | None,
        text: str | None,
        saved: bool | None,
    ) -> NoteRecord:
        """Update note."""
        ...

    def delete_note(self, note_id: str, user_id: str) -> None:
        """Delete note."""
        ...

    def list_conversations(self, user_id: str) -> list[ConversationRecord]:
        """List user's conversations."""
        ...

    def open_direct_conversation(
        self, *, user_id: str, peer: dict[str, object], now_iso: str
    ) -> ConversationRecord:
        """Open or reuse a direct conversation with peer metadata."""
        ...

    def list_messages(self, user_id: str, conversation_id: str) -> list[MessageRecord]:
        """List messages inside conversation."""
        ...

    def send_message(
        self,
        *,
        user_id: str,
        user_name: str,
        conversation_id: str,
        client_message_id: str,
        text: str,
        sent_at: str,
        attachment_name: str | None,
        attachment: bytes | None = None,
    ) -> tuple[MessageRecord, str]:
        """Idempotently store message and return (message, command_id)."""
        ...

    def get_message_attachment(
        self, user_id: str, conversation_id: str, message_id: str
    ) -> tuple[str, bytes]:
        """Read an attachment from the caller's conversation."""
        ...

    def mark_conversation_read(self, user_id: str, conversation_id: str) -> None:
        """Mark conversation as read for user."""
        ...

    def list_tickets(self, user_id: str, role: str) -> list[TicketRecord]:
        """List support tickets."""
        ...

    def create_ticket(
        self, *, user_id: str, service: str, location: str, description: str, now_iso: str
    ) -> TicketRecord:
        """Create support ticket."""
        ...

    def list_retake_requests(self, group_id: str) -> list[RetakeRequestRecord]:
        """List retake requests for group."""
        ...

    def create_retake_request(
        self, *, user_id: str, slot_id: str, group_id: str
    ) -> RetakeRequestRecord:
        """Create or resubmit retake request."""
        ...

    def decide_retake_request(self, *, request_id: str, decision: str) -> RetakeRequestRecord:
        """Approve or reject retake request."""
        ...

    def list_group_posts(self, group_id: str) -> list[GroupPostRecord]:
        """List group announcements."""
        ...

    def create_group_post(
        self, *, user_id: str, group_id: str, title: str, now_iso: str
    ) -> GroupPostRecord:
        """Publish group announcement."""
        ...

    def list_meetings(self) -> list[MeetingRecord]:
        """List teacher meeting records."""
        ...

    def upsert_meeting(self, *, lesson_id: str, url: str, now_iso: str) -> MeetingRecord:
        """Create or update meeting URL."""
        ...

    def set_meeting_state(self, *, lesson_id: str, started: bool, now_iso: str) -> MeetingRecord:
        """Start or end meeting."""
        ...
