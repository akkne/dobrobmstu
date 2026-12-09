import asyncio
import re
from collections.abc import Callable
from dataclasses import replace
from datetime import datetime, time, timedelta
from html import unescape

from .events import Events
from .messages import render
from .notifications import digest, due_notices
from .schedule import MOSCOW, ScheduleFile
from .users import Users


async def publish_schedule(
    schedule: ScheduleFile,
    users: Users,
    events: Events,
    clock: Callable[[], datetime],
    digest_time: time,
) -> None:
    published: dict[tuple[str, str], tuple[datetime, int]] = {}
    while True:
        await asyncio.to_thread(schedule.refresh)
        now = clock()
        published = {key: expiry for key, expiry in published.items() if expiry[0] > now}
        for user in await users.subscribers():
            group = schedule.find(user.group or "")
            if group is None:
                continue
            recipient, linked = await users.identity(user.chat_id)
            horizon = replace(user, first_minutes=1440, next_minutes=1440) if linked else user
            notices = due_notices(group, horizon, now, digest_time)
            if linked:
                # The digest can also be requested up to one day ahead of the usual evening slot.
                for days in (1, 2):
                    candidate = digest(group, now.date() + timedelta(days=days), digest_time)
                    if (
                        candidate.due_at - timedelta(days=1) <= now < candidate.expires_at
                        and candidate not in notices
                    ):
                        notices.append(candidate)
            for notice in notices:
                kind = "digest" if notice.kind == "digest" else "classStart"
                when = (
                    notice.due_at
                    if notice.slot is None
                    else datetime.combine(notice.day, notice.slot, MOSCOW)
                )
                lead = (
                    0
                    if notice.slot is None
                    else user.first_minutes
                    if notice.kind == "first"
                    else user.next_minutes
                )
                for part, text in enumerate(render(notice, group.name, user.language)):
                    identity = f"{group.name}/{kind}/{when.isoformat()}/{part}"
                    key = (str(recipient), identity)
                    signature = hash((text, notice.kind))
                    if key in published and published[key][1] == signature:
                        continue
                    await events.publish(
                        recipient,
                        identity,
                        kind,
                        unescape(re.sub(r"</?(?:b|pre)>", "", text)) if kind == "digest" else text,
                        notice.expires_at if kind == "digest" else when + timedelta(minutes=1),
                        scheduled=when,
                        version=int(now.timestamp() * 1_000_000),
                        lead=None if linked else max(0, lead),
                        group=group.name,
                        source=f"{notice.kind}/{when.isoformat()}/{part}",
                    )
                    published[key] = (notice.expires_at, signature)
        await asyncio.sleep(10)
