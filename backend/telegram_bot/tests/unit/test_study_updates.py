from dataclasses import replace
from datetime import date, datetime, timedelta
from uuid import UUID

import pytest

from schedule_bot.calendar_changes import change_text, compare_calendars
from schedule_bot.calendar_source import CalendarWindow, parse_calendar
from schedule_bot.grades import grade_messages, grade_snapshot, read_modules
from schedule_bot.schedule import MOSCOW, Lesson


def test_calendar_handles_alternating_weeks_and_cancelled_occurrence() -> None:
    calendar = b"""BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:generated-id
DTSTART:20261203T053000Z
DTEND:20261203T070500Z
SUMMARY:Calculus
ATTENDEE;CN="Teacher Name"
RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20270105
EXDATE:20261217T053000Z
END:VEVENT
BEGIN:VEVENT
UID:other-id
DTSTART:20261210T053000Z
DTEND:20261210T070500Z
SUMMARY:Programming
STATUS:CANCELLED
END:VEVENT
END:VCALENDAR
"""
    observed = parse_calendar(calendar, date(2026, 12, 22))
    (lesson,) = observed.lessons
    assert lesson.starts_at == datetime(2026, 12, 31, 8, 30, tzinfo=MOSCOW)
    assert lesson.teachers == ("Teacher Name",)
    (previous,) = parse_calendar(calendar, date(2026, 12, 10)).lessons
    assert previous.starts_at.date() == date(2026, 12, 3)


def test_calendar_changes_match_distinct_classes_and_ignore_day_rollover() -> None:
    now = datetime(2026, 12, 9, 18, 30, tzinfo=MOSCOW)
    day = datetime(2026, 12, 10, 8, 30, tzinfo=MOSCOW)
    previous = (
        Lesson("Алгебра", day, day + timedelta(minutes=95), "Лекция", "ГУК, 201", ()),
        Lesson(
            "Информатика",
            day + timedelta(hours=2),
            day + timedelta(hours=3),
            "Семинар",
            "ГУК, 311",
            (),
        ),
        Lesson(
            "Физика",
            day + timedelta(days=1),
            day + timedelta(days=1, hours=1),
            "Лекция",
            "УЛК, 420",
            (),
        ),
    )
    moved = replace(
        previous[0], starts_at=day + timedelta(days=4), ends_at=day + timedelta(days=4, minutes=95)
    )
    room = replace(previous[1], location="СМК, 101")
    today = now.date()
    other = replace(
        moved,
        title="Химия",
        starts_at=day + timedelta(days=8),
        ends_at=day + timedelta(days=8, hours=1),
    )
    first = CalendarWindow(today - timedelta(days=1), today + timedelta(days=8), previous)
    second = CalendarWindow(today, today + timedelta(days=9), (moved, room, other))
    notes = [change_text(change, "АК1", "ru") for change in compare_calendars(first, second, now)]
    assert len(notes) == 3
    assert any("Изменилась аудитория" in text and "101" in text and "311" in text for text in notes)
    assert any(
        "Занятие перенесено" in text and "10.12.2026" in text and "14.12.2026" in text
        for text in notes
    )
    assert any("Занятие отменено" in text and "Физика" in text for text in notes)
    assert not compare_calendars(second, second, now + timedelta(days=1))


def test_grades_filter_module_controls_and_use_the_correct_recipient() -> None:
    owner = UUID("40ef56d1-97b8-49d5-9607-4bdb674f6ebe")

    def snapshot(chat_id: int, value: str | None, homework: str) -> str:
        payload = {
            "data": {
                "student": {
                    "disciplines": [
                        {
                            "title": "Информатика",
                            "controls": [
                                {"type": "ДЗ", "week": "4", "value": homework},
                                {"type": "М", "week": "5", "value": value},
                                {"type": "М", "week": "9", "value": "12.5"},
                            ],
                        },
                    ]
                }
            }
        }
        return grade_snapshot(owner, chat_id, read_modules(payload))

    previous = snapshot(42, None, "20")
    assigned = snapshot(42, "0.00", "30")
    (note,) = grade_messages(previous, assigned, "ru")
    assert "Информатика · Модуль 1" in note
    assert "не выставлено → 0" in note
    (note,) = grade_messages(assigned, snapshot(42, "13,5", "50"), "en")
    assert "Module 1" in note
    assert "0 → 13.5" in note
    assert not grade_messages(assigned, snapshot(42, "0", "50"), "ru")
    with pytest.raises(ValueError, match="account or Telegram"):
        grade_messages(previous, snapshot(43, "5", "20"), "ru")
