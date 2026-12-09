import json
import logging
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID
from zoneinfo import ZoneInfo

MOSCOW = ZoneInfo("Europe/Moscow")
logger = logging.getLogger(__name__)


def group_key(name: str) -> str:
    return name.strip().casefold()


@dataclass(frozen=True)
class Lesson:
    title: str
    starts_at: datetime
    ends_at: datetime
    kind: str
    location: str
    teachers: tuple[str, ...]


@dataclass(frozen=True)
class ScheduleRule:
    lesson: Lesson
    last_day: date
    interval_weeks: int

    def occurrence(self, day: date) -> Lesson | None:
        delta = (day - self.lesson.starts_at.date()).days
        if delta < 0 or day > self.last_day:
            return None
        if delta and (not self.interval_weeks or delta % (7 * self.interval_weeks)):
            return None
        shift = timedelta(days=delta)
        return replace(
            self.lesson,
            starts_at=self.lesson.starts_at + shift,
            ends_at=self.lesson.ends_at + shift,
        )


@dataclass(frozen=True)
class GroupSchedule:
    name: str
    rules: tuple[ScheduleRule, ...]
    first_day: date | None
    last_day: date | None
    source_id: UUID | None = None

    def lessons_on(self, day: date) -> tuple[Lesson, ...] | None:
        if self.first_day is None or self.last_day is None:
            return None
        if not self.first_day <= day <= self.last_day:
            return None
        lessons = {lesson for rule in self.rules if (lesson := rule.occurrence(day)) is not None}
        return tuple(sorted(lessons, key=lambda x: (x.starts_at, x.title, x.location, x.teachers)))


def _timestamp(value: object) -> datetime:
    if not isinstance(value, str):
        raise TypeError("Invalid lesson timestamp")
    parsed = datetime.fromisoformat(value)
    if parsed.utcoffset() is None:
        raise ValueError("Lesson timestamp needs an offset")
    return parsed.astimezone(MOSCOW)


def _optional_text(value: object) -> str:
    if value is None:
        return ""
    if not isinstance(value, str):
        raise TypeError("Invalid schedule text")
    return value.strip()


def _rule(event: object) -> ScheduleRule:
    if not isinstance(event, dict):
        raise TypeError("Invalid schedule event")
    start = _timestamp(event.get("start"))
    end = _timestamp(event.get("end"))
    title = _optional_text(event.get("title"))
    teachers = event.get("teachers") or []
    if not title or end <= start or not isinstance(teachers, list):
        raise ValueError("Invalid lesson title, duration or teachers")
    lesson = Lesson(
        title,
        start,
        end,
        _optional_text(event.get("description")),
        _optional_text(event.get("location")),
        tuple(name for value in teachers if (name := _optional_text(value))),
    )
    recurrence = _optional_text(event.get("recurrence"))
    if not recurrence:
        return ScheduleRule(lesson, start.date(), 0)
    parts = dict(part.split("=", 1) for part in recurrence.removeprefix("RRULE:").split(";"))
    if (
        parts.get("FREQ") != "WEEKLY"
        or not parts.keys() <= {"FREQ", "INTERVAL", "UNTIL"}
        or "UNTIL" not in parts
    ):
        raise ValueError("Unsupported schedule recurrence")
    interval = int(parts.get("INTERVAL", "1"))
    until = date.fromisoformat(parts["UNTIL"])
    if interval < 1 or until < start.date():
        raise ValueError("Invalid schedule recurrence")
    return ScheduleRule(lesson, until, interval)


def _source_id(url: object) -> UUID | None:
    if not isinstance(url, str):
        return None
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.netloc != "lks.bmstu.ru":
        return None
    segments = parts.path.strip("/").split("/")
    if len(segments) == 2 and segments[0] == "schedule":
        try:
            return UUID(segments[1])
        except ValueError:
            pass
    return None


def load_schedule(path: Path) -> dict[str, GroupSchedule]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict) or raw.get("timeZone") != MOSCOW.key:
        raise ValueError("Expected schedule in Europe/Moscow")
    groups = raw.get("groups")
    if not isinstance(groups, list) or not groups:
        raise ValueError("Expected a non-empty list of groups")
    result: dict[str, GroupSchedule] = {}
    for group in groups:
        if not isinstance(group, dict) or not isinstance(group.get("events"), list):
            raise TypeError("Invalid group record")
        name = _optional_text(group.get("name"))
        if not name or group_key(name) in result:
            raise ValueError("Missing or repeated group name")
        rules = tuple(_rule(event) for event in group["events"])
        result[group_key(name)] = GroupSchedule(
            name,
            rules,
            min((rule.lesson.starts_at.date() for rule in rules), default=None),
            max((rule.last_day for rule in rules), default=None),
            _source_id(group.get("url")),
        )
    return result


class ScheduleFile:
    def __init__(self, path: Path) -> None:
        self.path = path
        self.groups: dict[str, GroupSchedule] = {}
        self.live: dict[str, GroupSchedule] = {}
        self._file_version: tuple[int, int, int] | None = None

    def refresh(self) -> None:
        try:
            stat = self.path.stat()
            version = (stat.st_ino, stat.st_mtime_ns, stat.st_size)
            if version == self._file_version:
                return
            self.groups = load_schedule(self.path)
        except FileNotFoundError:
            # External timetable exports are optional for portal delivery and account linking.
            return
        except (OSError, TypeError, ValueError) as error:
            if not self.groups:
                raise ValueError("Check TELEGRAM_SCHEDULE_FILE and its JSON format") from error
            logger.warning("Schedule refresh failed: %s", type(error).__name__)
        else:
            self._file_version = version
            logger.info("Loaded schedule for %d groups", len(self.groups))

    def find(self, group: str) -> GroupSchedule | None:
        key = group_key(group)
        loaded, live = self.groups.get(key), self.live.get(key)
        if loaded is not None and live is not None and loaded.source_id == live.source_id:
            return live
        return loaded
