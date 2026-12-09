"""Study plan slot allocation logic matching docs/personal-planner.md and frontend/index.html."""

from __future__ import annotations

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from portal_service.domain.models import (
    LessonRecord,
    PersonalEventRecord,
    PersonalTaskRecord,
    PlannerPreferencesRecord,
    PlanProposalItem,
    PlanProposalRecord,
    PlanUnscheduledItem,
)

PRIORITY_RANK: dict[str, int] = {"high": 0, "normal": 1, "low": 2}


def to_minutes(hhmm: str) -> int:
    """Convert HH:MM to minutes since midnight."""
    return int(hhmm[0:2]) * 60 + int(hhmm[3:5])


def iso_to_local_minutes(iso_str: str, tz: ZoneInfo) -> tuple[str, int]:
    """Convert ISO 8601 datetime to (YYYY-MM-DD, minutes_since_midnight) in tz."""
    dt = datetime.fromisoformat(iso_str).astimezone(tz)
    return dt.date().isoformat(), dt.hour * 60 + dt.minute


def compute_study_plan(
    *,
    tasks: list[PersonalTaskRecord],
    lessons: list[LessonRecord],
    events: list[PersonalEventRecord],
    prefs: PlannerPreferencesRecord,
    today_iso: str,
    tz: ZoneInfo,
) -> tuple[tuple[PlanProposalItem, ...], tuple[PlanUnscheduledItem, ...]]:
    """Compute free evening/preferred windows for pending tasks without modifying DB."""
    pending = [t for t in tasks if not t.done and t.due_date is not None]
    pending.sort(key=lambda t: (t.due_date or "9999-12-31", PRIORITY_RANK.get(t.priority, 1)))

    today_date = date.fromisoformat(today_iso)
    horizon_end = today_date + timedelta(days=30)
    start_of_window = to_minutes(prefs.start_time)
    end_of_window = to_minutes(prefs.end_time)

    # Index busy intervals by YYYY-MM-DD
    busy_by_day: dict[str, list[tuple[int, int]]] = {}
    for lesson in lessons:
        if lesson.status == "cancelled":
            continue
        day_str, start_min = iso_to_local_minutes(lesson.starts_at, tz)
        _, end_min = iso_to_local_minutes(lesson.ends_at, tz)
        busy_by_day.setdefault(day_str, []).append((max(480, start_min - 10), end_min + 5))

    for ev in events:
        if not ev.busy:
            continue
        s_min = max(480, to_minutes(ev.start_time) - 10)
        e_min = to_minutes(ev.end_time) + 5
        busy_by_day.setdefault(ev.day, []).append((s_min, e_min))

    allocated_by_day: dict[str, list[tuple[int, int]]] = {}
    slots: list[PlanProposalItem] = []
    unscheduled: list[PlanUnscheduledItem] = []

    for idx, task in enumerate(pending):
        due_date = date.fromisoformat(task.due_date or today_iso)
        last_day = min(due_date, horizon_end)
        windows: list[tuple[str, int, int]] = []

        cur = last_day
        while cur >= today_date:
            if not prefs.weekends and cur.weekday() >= 5:
                cur -= timedelta(days=1)
                continue
            day_str = cur.isoformat()
            occupied = sorted(
                busy_by_day.get(day_str, []) + allocated_by_day.get(day_str, []),
                key=lambda pair: pair[0],
            )
            cursor = start_of_window
            for occ_start, occ_end in occupied:
                if occ_end <= cursor:
                    continue
                if occ_start >= end_of_window:
                    break
                if occ_start - cursor >= 10:
                    windows.append((day_str, cursor, occ_start - 5))
                cursor = max(cursor, occ_end + 5)
            if end_of_window - cursor >= 5:
                windows.append((day_str, cursor, end_of_window))
            cur -= timedelta(days=1)

        single = next((w for w in windows if (w[2] - w[1]) >= task.minutes), None)
        chosen_windows = [single] if single else windows
        remaining = task.minutes
        for slot_i, (day_str, w_start, w_end) in enumerate(chosen_windows):
            chunk = min(remaining, w_end - w_start)
            if chunk <= 0:
                continue
            item_id = f"slot-{idx}-{task.id}-{slot_i}"
            slots.append(
                PlanProposalItem(
                    item_id=item_id,
                    task_id=task.id,
                    task_title=task.title,
                    day=day_str,
                    start_minute=w_start,
                    end_minute=w_start + chunk,
                )
            )
            allocated_by_day.setdefault(day_str, []).append((w_start, w_start + chunk))
            remaining -= chunk
            if remaining <= 0:
                break

        if remaining > 0:
            unscheduled.append(
                PlanUnscheduledItem(task_id=task.id, task_title=task.title, minutes=remaining)
            )

    slots.sort(key=lambda s: (s.day, s.start_minute))
    return tuple(slots), tuple(unscheduled)


def format_proposal_dict(proposal: PlanProposalRecord) -> dict[str, object]:
    """Serialize proposal to lowerCamelCase JSON."""
    return {
        "id": proposal.id,
        "status": proposal.status,
        "revision": proposal.revision,
        "createdAt": proposal.created_at,
        "items": [
            {
                "itemId": item.item_id,
                "taskId": item.task_id,
                "taskTitle": item.task_title,
                "day": item.day,
                "startMinute": item.start_minute,
                "endMinute": item.end_minute,
            }
            for item in proposal.items
        ],
        "unscheduled": [
            {
                "taskId": u.task_id,
                "taskTitle": u.task_title,
                "minutes": u.minutes,
            }
            for u in proposal.unscheduled
        ],
    }
