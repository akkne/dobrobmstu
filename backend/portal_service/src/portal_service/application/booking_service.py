"""Room availability search and booking request lifecycle."""

from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from portal_service.application.ports import Clock, PortalRepository, ScheduleCatalog
from portal_service.domain.errors import ForbiddenError, NotFoundError, ValidationError
from portal_service.domain.models import BookingKind, BookingRequestRecord, Caller, RoomInfo


def _parse_iso(value: str) -> datetime:
    try:
        dt = datetime.fromisoformat(value)
    except ValueError as exc:
        raise ValidationError(
            "Некорректный формат даты и времени ISO 8601.",
            "Invalid ISO 8601 date-time format.",
        ) from exc
    if dt.tzinfo is None:
        raise ValidationError(
            "Дата и время должны содержать часовое смещение.",
            "Date-time must include a timezone offset.",
        )
    return dt


def intervals_overlap(
    a_start: datetime, a_end: datetime, b_start: datetime, b_end: datetime
) -> bool:
    """Half-open interval overlap check [start, end)."""
    return a_start < b_end and b_start < a_end


class BookingService:
    """Coordinates room search, booking submission, approval, and cancellation."""

    def __init__(
        self, catalog: ScheduleCatalog, repo: PortalRepository, clock: Clock, tz: ZoneInfo
    ) -> None:
        self._catalog = catalog
        self._repo = repo
        self._clock = clock
        self._tz = tz

    def room_has_conflict(
        self, room_id: str, starts_at: str, ends_at: str, ignore_request_id: str | None = None
    ) -> bool:
        """Check scheduled classes and approved bookings for overlap."""
        req_start = _parse_iso(starts_at).astimezone(self._tz)
        req_end = _parse_iso(ends_at).astimezone(self._tz)
        day_iso = req_start.date().isoformat()

        for lesson in self._catalog.list_room_lessons(room_id, day_iso):
            l_start = datetime.fromisoformat(lesson.starts_at).astimezone(self._tz)
            l_end = datetime.fromisoformat(lesson.ends_at).astimezone(self._tz)
            if intervals_overlap(req_start, req_end, l_start, l_end):
                return True

        for booking in self._repo.list_approved_bookings_for_room(room_id, day_iso):
            if ignore_request_id and booking.id == ignore_request_id:
                continue
            b_start = datetime.fromisoformat(booking.starts_at).astimezone(self._tz)
            b_end = datetime.fromisoformat(booking.ends_at).astimezone(self._tz)
            if intervals_overlap(req_start, req_end, b_start, b_end):
                return True

        return False

    def search_rooms(
        self,
        *,
        caller: Caller,
        starts_at: str,
        ends_at: str,
        capacity: int = 1,
        equipment: str | None = None,
    ) -> list[RoomInfo]:
        """Search rooms free during [starts_at, ends_at) matching capacity & equipment."""
        if caller.role not in ("teacher", "lead", "admin"):
            raise ForbiddenError(
                "Подбор свободных аудиторий доступен преподавателю и администратору.",
                "Room availability search is restricted to instructors and administrators.",
            )
        req_start = _parse_iso(starts_at)
        req_end = _parse_iso(ends_at)
        if req_end <= req_start:
            raise ValidationError(
                "Конец интервала должен быть позже начала.",
                "End time must be after start time.",
            )
        if capacity < 1:
            raise ValidationError(
                "Минимальная вместимость должна быть не меньше 1.",
                "Minimum capacity must be at least 1.",
            )

        results: list[RoomInfo] = []
        for room in self._catalog.list_rooms():
            if room.capacity < capacity:
                continue
            if equipment and equipment not in room.equipment:
                continue
            if not self.room_has_conflict(room.id, starts_at, ends_at):
                results.append(room)
        return results

    def submit_request(
        self,
        *,
        caller: Caller,
        kind: BookingKind,
        room_id: str,
        title: str,
        starts_at: str,
        ends_at: str,
        lesson_id: str | None,
        idempotency_key: str | None,
    ) -> tuple[BookingRequestRecord, bool]:
        """Submit a booking or transfer request."""
        if caller.role not in ("teacher", "lead", "admin") or (
            caller.role == "lead" and kind != "booking"
        ):
            raise ForbiddenError(
                "Подавать заявки на аудитории могут только преподаватели.",
                "Only instructors can submit room booking requests.",
            )
        req_start = _parse_iso(starts_at)
        req_end = _parse_iso(ends_at)
        if req_end <= req_start:
            raise ValidationError(
                "Конец интервала должен быть позже начала.",
                "End time must be after start time.",
            )
        if self._catalog.get_room(room_id) is None:
            raise NotFoundError(
                "Указанная аудитория не найдена.",
                "The specified room was not found.",
            )
        if kind == "transfer" and not lesson_id:
            raise ValidationError(
                "Для заявки на перенос требуется lessonId.",
                "lessonId is required for transfer requests.",
            )
        clean_title = title.strip()
        if not clean_title:
            raise ValidationError(
                "Укажите цель бронирования.",
                "Booking purpose is required.",
            )

        return self._repo.create_booking(
            user_id=caller.id,
            author_name=caller.display_name,
            kind=kind,
            room_id=room_id,
            title=clean_title,
            starts_at=starts_at,
            ends_at=ends_at,
            lesson_id=lesson_id,
            idempotency_key=idempotency_key,
            now_iso=self._clock.now().isoformat(),
        )

    def get_request(self, *, caller: Caller, request_id: str) -> BookingRequestRecord:
        """Read booking request visible to author or admin."""
        record = self._repo.get_booking(request_id)
        if record is None:
            raise NotFoundError()
        if caller.role != "admin" and record.author_user_id != caller.id:
            raise NotFoundError()
        return record

    def decide(
        self,
        *,
        caller: Caller,
        request_id: str,
        decision: str,
        revision: int,
        idempotency_key: str | None,
    ) -> BookingRequestRecord:
        """Admin approves or rejects pending booking request with overlap protection."""
        if caller.role != "admin":
            raise ForbiddenError(
                "Рассматривать заявки может только администратор.",
                "Only administrators can review booking requests.",
            )
        if decision not in ("approve", "reject"):
            raise ValidationError(
                "Допустимые решения: approve или reject.",
                "Decision must be approve or reject.",
            )
        return self._repo.decide_booking(
            request_id=request_id,
            decision=decision,
            revision=revision,
            idempotency_key=idempotency_key,
            actor_user_id=caller.id,
            catalog_conflicts_fn=self._has_catalog_lesson_conflict,
            now_iso=self._clock.now().isoformat(),
        )

    def cancel(
        self,
        *,
        caller: Caller,
        request_id: str,
        revision: int,
        idempotency_key: str | None,
    ) -> BookingRequestRecord:
        """Author cancels pending booking request."""
        return self._repo.cancel_booking(
            request_id=request_id,
            user_id=caller.id,
            revision=revision,
            idempotency_key=idempotency_key,
            now_iso=self._clock.now().isoformat(),
        )

    def _has_catalog_lesson_conflict(self, room_id: str, starts_at: str, ends_at: str) -> bool:
        req_start = datetime.fromisoformat(starts_at).astimezone(self._tz)
        req_end = datetime.fromisoformat(ends_at).astimezone(self._tz)
        day_iso = req_start.date().isoformat()
        for lesson in self._catalog.list_room_lessons(room_id, day_iso):
            l_start = datetime.fromisoformat(lesson.starts_at).astimezone(self._tz)
            l_end = datetime.fromisoformat(lesson.ends_at).astimezone(self._tz)
            if intervals_overlap(req_start, req_end, l_start, l_end):
                return True
        return False
