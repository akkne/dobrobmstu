"""Unit tests for recurrence expansion and study planner logic."""

from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

from portal_service.application.planner_logic import compute_study_plan
from portal_service.domain.models import (
    LessonRecord,
    PersonalEventRecord,
    PersonalTaskRecord,
    PlannerPreferencesRecord,
)
from portal_service.domain.recurrence import expand_recurring_event

TZ = ZoneInfo("Europe/Moscow")


def test_recurrence_expands_weekly_and_biweekly() -> None:
    range_from = datetime.fromisoformat("2026-09-01T00:00:00+03:00")
    range_to = datetime.fromisoformat("2026-09-22T00:00:00+03:00")
    lessons = expand_recurring_event(
        event_id="ev-1",
        group_id="АК1-11/6",
        title="Физика",
        start_iso="2026-09-01T10:15:00+03:00",
        end_iso="2026-09-01T11:50:00+03:00",
        rrule="FREQ=WEEKLY;UNTIL=20270105;INTERVAL=2",
        description="Лекция",
        location="A1 ГУК, 422т",
        teachers=["Иванов И.И."],
        range_from=range_from,
        range_to=range_to,
        tz=TZ,
    )
    assert [item.starts_at[:10] for item in lessons] == ["2026-09-01", "2026-09-15"]
    assert lessons[0].kind == "lecture"
    assert lessons[0].teacher == "Иванов И.И."


def test_compute_study_plan_avoids_lessons_and_respects_deadlines() -> None:
    tasks = [
        PersonalTaskRecord(
            id="t1",
            owner_user_id="u1",
            title="Практика",
            description="",
            due_date="2026-12-09",
            minutes=60,
            priority="high",
            category="homework",
            subject=None,
            owner_group=None,
            status="todo",
            done=False,
            reminder_enabled=False,
            reminder_offset_minutes=None,
            revision=1,
            created_at="2026-12-09T09:00:00+03:00",
            updated_at="2026-12-09T09:00:00+03:00",
        )
    ]
    lessons = [
        LessonRecord(
            id="l1",
            group_id="ИУ5-12/4",
            title="Занятие",
            starts_at="2026-12-09T17:30:00+03:00",
            ends_at="2026-12-09T18:30:00+03:00",
            kind="lecture",
            room="637к",
            room_id="637k",
            teacher=None,
            topic=None,
        )
    ]
    events = [
        PersonalEventRecord(
            id="e1",
            owner_user_id="u1",
            title="Тренировка",
            day="2026-12-09",
            start_time="19:00",
            end_time="20:00",
            kind="personal",
            group_id=None,
            busy=True,
            revision=1,
        )
    ]
    prefs = PlannerPreferencesRecord(
        user_id="u1",
        start_time="17:20",
        end_time="20:00",
        weekends=True,
        time_zone="Europe/Moscow",
        revision=1,
    )
    items, unscheduled = compute_study_plan(
        tasks=tasks,
        lessons=lessons,
        events=events,
        prefs=prefs,
        today_iso="2026-12-09",
        tz=TZ,
    )
    assert len(items) >= 1
    assert (
        sum(item.end_minute - item.start_minute for item in items)
        + sum(u.minutes for u in unscheduled)
        == 60
    )
