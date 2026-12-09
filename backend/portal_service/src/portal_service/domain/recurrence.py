"""Recurrence expansion for BMSTU recurring schedule entries."""

from __future__ import annotations

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from portal_service.domain.models import LessonKind, LessonRecord


def map_lesson_kind(description: str | None) -> LessonKind:
    """Map BMSTU description label to portal lesson kind."""
    if not description:
        return "seminar"
    normalized = description.lower()
    if "лекц" in normalized:
        return "lecture"
    if "лаборатор" in normalized or "практик" in normalized:
        return "practice"
    return "seminar"


def parse_rrule(rrule: str | None) -> tuple[date | None, int]:
    """Parse FREQ=WEEKLY;UNTIL=YYYYMMDD;INTERVAL=N into (until_date, interval_weeks)."""
    if not rrule:
        return None, 1
    until: date | None = None
    interval = 1
    for part in rrule.split(";"):
        key, _, val = part.partition("=")
        key = key.strip().upper()
        val = val.strip()
        if key == "UNTIL" and len(val) >= 8 and val[:8].isdigit():
            until = date(int(val[0:4]), int(val[4:6]), int(val[6:8]))
        elif key == "INTERVAL" and val.isdigit():
            interval = max(1, int(val))
    return until, interval


def expand_recurring_event(
    *,
    event_id: str,
    group_id: str,
    title: str,
    start_iso: str,
    end_iso: str,
    rrule: str | None,
    description: str | None,
    location: str | None,
    teachers: list[str] | None,
    range_from: datetime,
    range_to: datetime,
    tz: ZoneInfo,
) -> list[LessonRecord]:
    """Expand a recurring weekly event into concrete lessons within [range_from, range_to)."""
    base_start = datetime.fromisoformat(start_iso).astimezone(tz)
    base_end = datetime.fromisoformat(end_iso).astimezone(tz)
    duration = base_end - base_start
    until_date, interval_weeks = parse_rrule(rrule)
    kind = map_lesson_kind(description)
    teacher_name = ", ".join(teachers) if teachers else None
    room_name = location.strip() if isinstance(location, str) and location.strip() else None

    if not rrule:
        if range_from <= base_start < range_to:
            return [
                LessonRecord(
                    id=event_id,
                    group_id=group_id,
                    title=title,
                    starts_at=base_start.isoformat(),
                    ends_at=base_end.isoformat(),
                    kind=kind,
                    room=room_name,
                    room_id=None,
                    teacher=teacher_name,
                    topic=description,
                )
            ]
        return []

    step = timedelta(days=7 * interval_weeks)
    from_local_date = range_from.astimezone(tz).date()
    base_date = base_start.date()

    if from_local_date > base_date:
        weeks_diff = (from_local_date - base_date).days // (7 * interval_weeks)
        cur_date = base_date + timedelta(days=weeks_diff * 7 * interval_weeks)
    else:
        cur_date = base_date

    results: list[LessonRecord] = []
    max_date = range_to.astimezone(tz).date() + timedelta(days=1)
    if until_date is not None and until_date < max_date:
        max_date = until_date

    while cur_date <= max_date:
        occ_start = datetime(
            cur_date.year,
            cur_date.month,
            cur_date.day,
            base_start.hour,
            base_start.minute,
            base_start.second,
            tzinfo=tz,
        )
        occ_end = occ_start + duration
        if range_from <= occ_start < range_to:
            occ_id = f"{event_id}:{cur_date.isoformat()}"
            results.append(
                LessonRecord(
                    id=occ_id,
                    group_id=group_id,
                    title=title,
                    starts_at=occ_start.isoformat(),
                    ends_at=occ_end.isoformat(),
                    kind=kind,
                    room=room_name,
                    room_id=None,
                    teacher=teacher_name,
                    topic=description,
                )
            )
        cur_date = cur_date + step
    return results
