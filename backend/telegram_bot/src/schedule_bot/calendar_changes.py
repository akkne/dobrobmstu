import json
from collections.abc import Callable
from dataclasses import asdict, dataclass
from datetime import date, datetime, timedelta

from .calendar_source import LOOKAHEAD_DAYS, MATCH_DAYS, CalendarWindow
from .messages import lesson_text, local
from .preferences import Language
from .schedule import MOSCOW, Lesson


def export_calendar(window: CalendarWindow) -> str:
    lessons = [
        {
            **asdict(lesson),
            "starts_at": lesson.starts_at.isoformat(),
            "ends_at": lesson.ends_at.isoformat(),
        }
        for lesson in window.lessons
    ]
    return json.dumps(
        [window.first_day.isoformat(), window.last_day.isoformat(), lessons], ensure_ascii=False
    )


def import_calendar(value: str) -> CalendarWindow:
    first, last, records = json.loads(value)
    return CalendarWindow(
        date.fromisoformat(first),
        date.fromisoformat(last),
        tuple(
            Lesson(
                row["title"],
                datetime.fromisoformat(row["starts_at"]),
                datetime.fromisoformat(row["ends_at"]),
                row["kind"],
                row["location"],
                tuple(row["teachers"]),
            )
            for row in records
        ),
    )


@dataclass(frozen=True)
class LessonChange:
    previous: Lesson
    updated: Lesson | None


def _subject(lesson: Lesson) -> tuple[str, str]:
    return lesson.title.casefold(), lesson.kind.casefold()


def _slot(lesson: Lesson) -> tuple[datetime, datetime]:
    return lesson.starts_at, lesson.ends_at


def _same_place(one: str, other: str) -> bool:
    return one.casefold().split() == other.casefold().split()


def _match_unique(
    before: list[Lesson], after: list[Lesson], match: Callable[[Lesson, Lesson], bool]
) -> list[tuple[Lesson, Lesson]]:
    pairs = []
    for old in before[:]:
        options = [new for new in after if match(old, new)]
        if len(options) == 1 and sum(match(candidate, options[0]) for candidate in before) == 1:
            new = options[0]
            before.remove(old)
            after.remove(new)
            pairs.append((old, new))
    return pairs


def _nearby(one: Lesson, other: Lesson) -> bool:
    return (
        _subject(one) == _subject(other)
        and abs((one.starts_at.date() - other.starts_at.date()).days) <= MATCH_DAYS
    )


def compare_calendars(
    previous: CalendarWindow, current: CalendarWindow, now: datetime
) -> list[LessonChange]:
    first = max(previous.first_day, current.first_day)
    last = min(previous.last_day, current.last_day)
    before = [lesson for lesson in previous.lessons if first <= lesson.starts_at.date() <= last]
    after = [lesson for lesson in current.lessons if first <= lesson.starts_at.date() <= last]
    # The university can regenerate ICS UIDs. Keep unchanged classes by subject, slot and room.
    for old in before[:]:
        for new in after:
            if (
                _subject(old) == _subject(new)
                and _slot(old) == _slot(new)
                and _same_place(old.location, new.location)
            ):
                before.remove(old)
                after.remove(new)
                break
    rooms = _match_unique(
        before, after, lambda old, new: _subject(old) == _subject(new) and _slot(old) == _slot(new)
    )
    # A nearby unique match can also have both its time and room changed.
    moves = _match_unique(before, after, _nearby)
    # Competing matches are ambiguous. A missing class with no candidate is a cancellation.
    cancelled = [(old, None) for old in before if not any(_nearby(old, new) for new in after)]
    horizon = now.astimezone(MOSCOW).date() + timedelta(days=LOOKAHEAD_DAYS)
    return [
        LessonChange(old, new)
        for old, new in [*rooms, *moves, *cancelled]
        if now <= old.starts_at and old.starts_at.date() <= horizon
    ]


def change_text(change: LessonChange, group: str, language: Language) -> str:
    old, new = change.previous, change.updated
    if new is None:
        headline = local(language, "❌ Занятие отменено", "❌ Class cancelled")
        return f"{headline} · {group}\n{old.starts_at:%d.%m.%Y}\n\n{lesson_text(old, language)}"
    old_location = old.location or local(language, "не указано", "not listed")
    if _slot(old) != _slot(new):
        headline = local(language, "🔄 Занятие перенесено", "🔄 Class rescheduled")
        before = local(language, "Было", "Previously")
        details = f"{before} {old.starts_at:%d.%m.%Y %H:%M}–{old.ends_at:%H:%M} · {old_location}"
    else:
        headline = local(language, "📍 Изменилась аудитория", "📍 Room changed")
        details = f"{local(language, 'Прежнее место', 'Previous location')} {old_location}"
    return (
        f"{headline} · {group}\n{new.starts_at:%d.%m.%Y}\n{details}\n\n{lesson_text(new, language)}"
    )
