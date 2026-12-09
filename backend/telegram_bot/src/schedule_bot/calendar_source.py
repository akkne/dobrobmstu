import re
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from uuid import UUID

import aiohttp
import recurring_ical_events
from icalendar import Calendar

from .schedule import MOSCOW, Lesson

LKS_ORIGIN = "https://lks.bmstu.ru"
LOOKAHEAD_DAYS = 7
MATCH_DAYS = 7


@dataclass(frozen=True)
class CalendarWindow:
    first_day: date
    last_day: date
    lessons: tuple[Lesson, ...]


def _moscow(value: object) -> datetime:
    if not isinstance(value, datetime):
        raise TypeError("A class must have a date and time")
    return value.replace(tzinfo=value.tzinfo or MOSCOW).astimezone(MOSCOW)


def _class(event: Any) -> Lesson:
    start, end = _moscow(event.decoded("DTSTART")), _moscow(event.decoded("DTEND"))
    title = str(event.get("SUMMARY") or "").strip()
    if not title or end <= start:
        raise ValueError("Invalid calendar event")
    attendees = event.get("ATTENDEE", [])
    if not isinstance(attendees, list):
        attendees = [attendees]
    return Lesson(
        title,
        start,
        end,
        str(event.get("DESCRIPTION") or "").strip(),
        str(event.get("LOCATION") or "").strip(),
        tuple(str(item.params["CN"]) for item in attendees if item.params.get("CN")),
    )


def parse_calendar(content: bytes, today: date) -> CalendarWindow:
    # The LKS feed can omit calendar addresses while still supplying attendee names.
    content = re.sub(rb'(?m)^(ATTENDEE;CN="[^"\r\n]*")(\r?)$', rb"\1:urn:bmstu:teacher\2", content)
    calendar = Calendar.from_ical(content)
    events = calendar.walk("VEVENT")
    if not events:
        raise ValueError("The group calendar contains no events")
    first = today - timedelta(days=MATCH_DAYS)
    last = today + timedelta(days=LOOKAHEAD_DAYS + MATCH_DAYS)
    for event in events:
        rule = event.get("RRULE")
        if rule is not None:
            for index, until in enumerate(rule.get("UNTIL", [])):
                # The LKS feed uses an all-day UNTIL even when DTSTART is UTC.
                if isinstance(until, date) and not isinstance(until, datetime):
                    rule["UNTIL"][index] = datetime.combine(until, time.max, MOSCOW).astimezone(UTC)
    occurrences = recurring_ical_events.of(calendar, keep_recurrence_attributes=True).between(
        datetime.combine(first, time.min, MOSCOW),
        datetime.combine(last + timedelta(days=1), time.min, MOSCOW),
    )
    lessons = {
        _class(event)
        for event in occurrences
        if str(event.get("STATUS", "")).upper() != "CANCELLED"
    }
    return CalendarWindow(first, last, tuple(sorted(lessons, key=lambda x: (x.starts_at, x.title))))


class BmstuCalendar:
    def __init__(self, session: aiohttp.ClientSession) -> None:
        self.session = session

    async def read(self, group_id: UUID, today: date) -> CalendarWindow:
        async with self.session.get(
            f"{LKS_ORIGIN}/lks-back/srv/v2/ics/{group_id}", allow_redirects=False
        ) as response:
            if response.status != 200:
                raise ValueError(f"Calendar returned HTTP {response.status}")
            content = await response.read()
        return parse_calendar(content, today)
