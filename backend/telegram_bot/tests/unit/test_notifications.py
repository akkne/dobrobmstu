from dataclasses import replace
from datetime import date, datetime, time

from schedule_bot.messages import render
from schedule_bot.notifications import Delivery, digest, due_notices
from schedule_bot.preferences import Preferences
from schedule_bot.schedule import MOSCOW, ScheduleFile


def test_timetable_alternates_and_stops_at_end_of_export(schedule: ScheduleFile) -> None:
    group = schedule.find("ак1-11/6")
    assert group
    assert len(group.lessons_on(date(2026, 12, 10)) or ()) == 3
    assert len(group.lessons_on(date(2026, 12, 17)) or ()) == 2
    assert len(group.lessons_on(date(2026, 12, 24)) or ()) == 3
    assert group.lessons_on(date(2026, 12, 20)) == ()
    assert group.lessons_on(date(2027, 1, 7)) is None


def test_first_slot_and_later_slot_have_separate_settings(schedule: ScheduleFile) -> None:
    group = schedule.find("АК1-11/6")
    assert group
    prefs = Preferences(42, group.name, 60, 10)

    def at(hour: int, minute: int) -> list[str]:
        now = datetime(2026, 12, 10, hour, minute, tzinfo=MOSCOW)
        return [notice.kind for notice in due_notices(group, prefs, now, time(20))]

    assert at(7, 29) == []
    assert at(7, 30) == ["first"]
    assert at(8, 30) == []
    assert at(8, 35) == []
    assert at(10, 4) == []
    assert at(10, 5) == ["next"]
    assert at(10, 15) == []

    now = datetime(2026, 12, 10, 7, 30, tzinfo=MOSCOW)
    (notice,) = due_notices(group, prefs, now, time(20))
    assert notice.lessons and len(notice.lessons) == 2
    assert Delivery.from_key(notice.key(prefs).encode()).slot == time(8, 30)
    assert not due_notices(group, replace(prefs, first_minutes=-1), now, time(20))


def test_digest_contains_all_lesson_details_and_distinguishes_empty_days(
    schedule: ScheduleFile,
) -> None:
    group = schedule.find("АК1-11/6")
    assert group
    prefs = Preferences(42, group.name)
    before = datetime(2026, 12, 9, 19, 59, tzinfo=MOSCOW)
    assert not due_notices(group, prefs, before, time(20))
    now = datetime(2026, 12, 9, 20, 0, tzinfo=MOSCOW)
    (notice,) = due_notices(group, prefs, now, time(20))
    (text,) = render(notice, group.name, "ru")
    assert "Расписание на завтра" in text
    header, *rows = [
        [cell.strip() for cell in line.strip("│").split("│")]
        for line in text.splitlines()
        if line.startswith("│")
    ]
    assert header == ["Время", "Занятие", "Информация"]
    assert rows[0][0] == "08:30–10:05"
    assert "Алгебра" in rows[0][1]
    details = " ".join(row[2] for row in rows if row[2])
    assert "Аудитория: 401к, 201" in details
    assert 'Корпус: B4, B4K ЦК "Конгресс-холл", A1 ГУК' in details
    assert "Преподаватель: Иванов Иван Иванович, Петров Пётр Петрович" in details
    assert "No classes." in render(digest(group, date(2026, 12, 20), time(20)), group.name, "en")[0]
    assert (
        "No timetable data"
        in render(digest(group, date(2027, 1, 7), time(20)), group.name, "en")[0]
    )


def test_external_export_can_arrive_after_startup(schedule: ScheduleFile, tmp_path) -> None:
    target = tmp_path / "external.json"
    external = ScheduleFile(target)
    external.refresh()
    assert external.find("АК1-11/6") is None
    target.write_bytes(schedule.path.read_bytes())
    external.refresh()
    assert external.find("АК1-11/6") is not None
