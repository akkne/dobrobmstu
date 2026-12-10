"""Academic directory, BMSTU schedule catalog, rooms, teams, and news."""

from __future__ import annotations

import json
import logging
from dataclasses import replace
from datetime import datetime, timedelta
from hashlib import sha256
from pathlib import Path
from typing import Any
from unicodedata import category, normalize
from zoneinfo import ZoneInfo

from pydantic import TypeAdapter, ValidationError

from portal_service.domain.errors import UpstreamUnavailableError
from portal_service.domain.models import (
    GroupInfo,
    LessonRecord,
    NewsItem,
    RetakeSlot,
    RoomInfo,
    TeacherInfo,
    TeamProfile,
)
from portal_service.domain.recurrence import expand_recurring_event
from portal_service.infrastructure.study_groups import group_option, valid_group_name

logger = logging.getLogger(__name__)


def _bmstu_group(name: str, source_url: str | None = None) -> GroupInfo:
    return GroupInfo(
        id=name,
        name=name,
        program="МГТУ им. Н.Э. Баумана",
        faculty=name.split("-", 1)[0],
        source_url=source_url,
    )


def _normalize_group_name(value: str) -> str:
    return "".join(
        "-" if category(char) == "Pd" or char == "−" else char
        for char in normalize("NFKC", value).casefold()
        if not char.isspace()
    )


def _norm_room_token(value: str) -> str:
    return value.lower().replace("к", "k").strip()


class BmstuScheduleCatalog:
    """Read-only catalog built from the configured university export."""

    def __init__(self, schedule_file: Path | None, tz: ZoneInfo) -> None:
        self._tz = tz
        self._groups: dict[str, GroupInfo] = {}
        self._group_order: list[str] = []
        self._bmstu_raw_events: dict[str, list[dict[str, Any]]] = {}
        self._rooms: dict[str, RoomInfo] = {}
        self._room_ids_by_label: dict[str, str] = {}
        self._retake_slots: dict[str, list[RetakeSlot]] = {}
        self._teams: list[TeamProfile] = []
        self._news: list[NewsItem] = []
        self._teachers: dict[str, TeacherInfo] = {}

        self._catalog_loaded = False
        if schedule_file is not None and schedule_file.is_file():
            self._load_bmstu_file(schedule_file)
        self._options = [group_option(name) for name in sorted(self._groups)]
        self._groups_by_normalized_name: dict[str, GroupInfo | None] = {}
        for group in self._groups.values():
            key = _normalize_group_name(group.name)
            self._groups_by_normalized_name[key] = (
                None if key in self._groups_by_normalized_name else group
            )
        self._index_teachers()

    def _load_bmstu_file(self, path: Path) -> None:
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            logger.warning("Failed to read BMSTU schedule file %s: %s", path, exc)
            return

        if not isinstance(payload, dict):
            return
        try:
            self._rooms = {
                room.id: room
                for room in TypeAdapter(list[RoomInfo]).validate_python(payload.get("rooms", []))
            }
            self._room_ids_by_label = {
                _norm_room_token(room.label): room.id for room in self._rooms.values()
            }
            self._retake_slots = TypeAdapter(dict[str, list[RetakeSlot]]).validate_python(
                payload.get("retakeSlots", {})
            )
            self._teams = TypeAdapter(list[TeamProfile]).validate_python(payload.get("teams", []))
            self._news = sorted(
                TypeAdapter(list[NewsItem]).validate_python(payload.get("news", [])),
                key=lambda item: item.published_at,
                reverse=True,
            )
        except ValidationError as exc:
            logger.warning(
                "Invalid supplementary data in schedule export %s: %d errors",
                path,
                exc.error_count(),
            )

        groups = payload.get("groups")
        if not isinstance(groups, list):
            return
        try:
            if any(not isinstance(entry, dict) for entry in groups):
                raise ValueError("Expected group objects")
            names = [valid_group_name(entry.get("name")) for entry in groups]
        except ValueError as exc:
            logger.warning("Invalid group catalog in %s: %s", path, exc)
            return
        self._catalog_loaded = True
        for entry, name in zip(groups, names):
            if name in self._groups:
                continue
            self._groups[name] = _bmstu_group(name, entry.get("url"))
            self._group_order.append(name)
            raw_events = entry.get("events")
            if isinstance(raw_events, list):
                self._bmstu_raw_events[name] = [e for e in raw_events if isinstance(e, dict)]

    def _index_teachers(self) -> None:
        disciplines_by_teacher: dict[str, set[str]] = {}
        for events in self._bmstu_raw_events.values():
            for event in events:
                teachers, title = event.get("teachers"), event.get("title")
                if not isinstance(teachers, list) or not isinstance(title, str):
                    continue
                for teacher in teachers:
                    if isinstance(teacher, str) and teacher.strip():
                        disciplines_by_teacher.setdefault(teacher.strip(), set()).add(title)
        for name, disciplines in sorted(disciplines_by_teacher.items()):
            teacher_id = sha256(name.encode()).hexdigest()[:32]
            self._teachers[teacher_id] = TeacherInfo(
                id=teacher_id,
                display_name=name,
                department="",
                disciplines=tuple(sorted(disciplines)),
                office_room_id=None,
            )

    def list_groups(self, query: str | None = None, limit: int = 50) -> list[GroupInfo]:
        needle = query.strip().lower() if query else ""
        items: list[GroupInfo] = []
        for gid in self._group_order:
            grp = self._groups[gid]
            if not needle or needle in grp.name.lower() or needle in grp.faculty.lower():
                items.append(grp)
                if len(items) >= limit:
                    break
        return items

    def _require_study_catalog(self) -> None:
        if not self._catalog_loaded:
            raise UpstreamUnavailableError(
                "study_group_catalog_unavailable",
                "Справочник групп недоступен.",
                "The study group catalog is unavailable.",
            )

    def study_groups(self) -> list[dict[str, str | None]]:
        self._require_study_catalog()
        return self._options

    def resolve_group(self, name: str) -> GroupInfo | None:
        self._require_study_catalog()
        return self._groups.get(name) or self._groups_by_normalized_name.get(
            _normalize_group_name(name)
        )

    def get_group(self, group_id: str) -> GroupInfo | None:
        return self._groups.get(group_id)

    def get_lessons(
        self, group_id: str, range_from: datetime, range_to: datetime
    ) -> list[LessonRecord]:
        raw_events = self._bmstu_raw_events.get(group_id, [])
        expanded: list[LessonRecord] = []
        for ev in raw_events:
            ev_id = str(ev.get("id", ""))
            title = str(ev.get("title", ""))
            start_iso = ev.get("start")
            end_iso = ev.get("end")
            if not (ev_id and title and isinstance(start_iso, str) and isinstance(end_iso, str)):
                continue
            teachers_raw = ev.get("teachers")
            teachers = [str(t) for t in teachers_raw] if isinstance(teachers_raw, list) else None
            expanded.extend(
                expand_recurring_event(
                    event_id=ev_id,
                    group_id=group_id,
                    title=title,
                    start_iso=start_iso,
                    end_iso=end_iso,
                    rrule=ev.get("recurrence") if isinstance(ev.get("recurrence"), str) else None,
                    description=(
                        ev.get("description") if isinstance(ev.get("description"), str) else None
                    ),
                    location=ev.get("location") if isinstance(ev.get("location"), str) else None,
                    teachers=teachers,
                    range_from=range_from,
                    range_to=range_to,
                    tz=self._tz,
                )
            )
        expanded.sort(key=lambda item: (item.starts_at, item.id))
        return [
            replace(item, room_id=self._room_ids_by_label.get(_norm_room_token(item.room)))
            if item.room
            else item
            for item in expanded
        ]

    def get_lesson_by_id(self, lesson_id: str) -> LessonRecord | None:
        base_id, separator, day_part = lesson_id.rpartition(":")
        for group_id, events in self._bmstu_raw_events.items():
            for event in events:
                event_id = str(event.get("id", ""))
                start = event.get("start")
                if not isinstance(start, str) or event_id not in {lesson_id, base_id}:
                    continue
                if event_id == base_id and separator:
                    try:
                        start = (
                            datetime.fromisoformat(day_part).replace(tzinfo=self._tz).isoformat()
                        )
                    except ValueError:
                        continue
                day = (
                    datetime.fromisoformat(start)
                    .astimezone(self._tz)
                    .replace(hour=0, minute=0, second=0, microsecond=0)
                )
                for item in self.get_lessons(group_id, day, day + timedelta(days=1)):
                    if item.id == lesson_id:
                        return item
        return None

    def list_rooms(self) -> list[RoomInfo]:
        return list(self._rooms.values())

    def get_room(self, room_id: str) -> RoomInfo | None:
        return self._rooms.get(room_id)

    def list_room_lessons(self, room_id: str, day_iso: str) -> list[LessonRecord]:
        if room_id not in self._rooms:
            return []
        day = datetime.fromisoformat(day_iso).replace(tzinfo=self._tz)
        matches = [
            lesson
            for group_id in self._bmstu_raw_events
            for lesson in self.get_lessons(group_id, day, day + timedelta(days=1))
            if lesson.room_id == room_id and lesson.status != "cancelled"
        ]
        return sorted(matches, key=lambda item: item.starts_at)

    def list_teachers(self, query: str | None = None) -> list[TeacherInfo]:
        needle = query.strip().lower() if query else ""
        return [
            t
            for t in self._teachers.values()
            if not needle
            or needle in t.display_name.lower()
            or any(needle in d.lower() for d in t.disciplines)
        ]

    def get_teacher(self, teacher_id: str) -> TeacherInfo | None:
        return self._teachers.get(teacher_id)

    def list_retake_slots(self, group_id: str) -> list[RetakeSlot]:
        return self._retake_slots.get(group_id, [])

    def list_teams(self) -> list[TeamProfile]:
        return list(self._teams)

    def list_news(self) -> list[NewsItem]:
        return list(self._news)

    def get_news(self, news_id: str) -> NewsItem | None:
        return next((item for item in self._news if item.id == news_id), None)
