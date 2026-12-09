from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from itertools import groupby
from typing import Literal, cast

from .preferences import Preferences
from .schedule import MOSCOW, GroupSchedule, Lesson

Kind = Literal["digest", "first", "next", "start"]
KINDS = {"digest", "first", "next", "start"}


@dataclass(frozen=True)
class Notice:
    kind: Kind
    day: date
    due_at: datetime
    expires_at: datetime
    lessons: tuple[Lesson, ...] | None
    slot: time | None = None

    def key(self, preferences: Preferences) -> str:
        slot = self.slot.isoformat() if self.slot else ""
        return json.dumps(
            [preferences.chat_id, preferences.group, self.kind, self.day.isoformat(), slot],
            ensure_ascii=False,
            separators=(",", ":"),
        )


@dataclass(frozen=True)
class Delivery:
    chat_id: int
    group: str
    kind: Kind
    day: date
    slot: time | None

    @classmethod
    def from_key(cls, key: bytes | None) -> Delivery:
        raw = json.loads(key.decode("utf-8") if key is not None else "null")
        if not isinstance(raw, list) or len(raw) != 5:
            raise ValueError("Invalid Telegram delivery key")
        chat_id, group, kind, day, slot = raw
        if (
            type(chat_id) is not int
            or chat_id <= 0
            or not isinstance(group, str)
            or not group
            or not isinstance(kind, str)
            or kind not in KINDS
            or not isinstance(day, str)
            or not isinstance(slot, str)
            or bool(slot) == (kind == "digest")
        ):
            raise ValueError("Invalid Telegram delivery fields")
        return cls(
            chat_id,
            group,
            cast("Kind", kind),
            date.fromisoformat(day),
            time.fromisoformat(slot) if slot else None,
        )


def digest(group: GroupSchedule, day: date, send_time: time) -> Notice:
    previous = day - timedelta(days=1)
    return Notice(
        "digest",
        day,
        datetime.combine(previous, send_time, MOSCOW),
        datetime.combine(day, time.min, MOSCOW),
        group.lessons_on(day),
    )


def due_notices(
    group: GroupSchedule, preferences: Preferences, now: datetime, digest_time: time
) -> list[Notice]:
    today = now.astimezone(MOSCOW).date()
    tomorrow = today + timedelta(days=1)
    notices = [digest(group, tomorrow, digest_time)]
    for day in (today, tomorrow):
        lessons = group.lessons_on(day) or ()
        for index, (starts_at, simultaneous) in enumerate(
            groupby(lessons, key=lambda x: x.starts_at)
        ):
            slot = starts_at.time()
            same_time = tuple(simultaneous)
            start_expires = min(starts_at + timedelta(minutes=5), min(x.ends_at for x in same_time))
            notices.append(Notice("start", day, starts_at, start_expires, same_time, slot))
            minutes = preferences.next_minutes if index else preferences.first_minutes
            if minutes:
                kind: Kind = "next" if index else "first"
                due_at = starts_at - timedelta(minutes=minutes)
                notices.append(Notice(kind, day, due_at, starts_at, same_time, slot))
    return [notice for notice in notices if notice.due_at <= now < notice.expires_at]
