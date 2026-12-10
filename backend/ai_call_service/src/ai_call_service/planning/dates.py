from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from ai_call_service.planning.contracts import CalendarDay, Day, MonthDay, RelativeDay


class Ambiguous(ValueError):
    pass


def zone(name: str) -> ZoneInfo:
    try:
        return ZoneInfo(name)
    except (ValueError, ZoneInfoNotFoundError):
        raise Ambiguous from None


def day(ref: Day, today: date) -> date:
    if isinstance(ref, CalendarDay):
        return ref.date
    if isinstance(ref, RelativeDay):
        return today + timedelta(days=ref.offset)
    if isinstance(ref, MonthDay):
        for year in range(today.year, min(9999, today.year + 8) + 1):
            try:
                candidate = date(year, ref.month, ref.day)
            except ValueError:
                continue
            if candidate >= today:
                return candidate
        raise Ambiguous
    weekday = today.isoweekday()
    delta = ref.weekday - weekday
    if ref.nextWeek:
        return today + timedelta(days=7 + delta)
    if delta == 0:
        raise Ambiguous
    return today + timedelta(days=delta % 7)


def instant(date_: date, time_: time, zone_: ZoneInfo) -> datetime:
    if time_.tzinfo is not None or time_.second or time_.microsecond:
        raise Ambiguous
    naive = datetime.combine(date_, time_)
    first = naive.replace(tzinfo=zone_, fold=0)
    other = naive.replace(tzinfo=zone_, fold=1)
    if (
        first.utcoffset() != other.utcoffset()
        or first.astimezone(UTC).astimezone(zone_).replace(tzinfo=None) != naive
    ):
        raise Ambiguous
    return first
