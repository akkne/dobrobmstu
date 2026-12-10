import re
from datetime import UTC, datetime, time, timedelta
from hashlib import sha256
from uuid import UUID

from ai_call_service.domain.errors import ServiceError
from ai_call_service.planning.contracts import ClockInterval, EventDraft, ProposalRequest
from ai_call_service.planning.dates import Ambiguous, day, instant, zone
from ai_call_service.planning.nlp import PlanningNlp
from ai_call_service.planning.planner_http import PlannerHttp

EVENT_PATH = "/internal/v1/planner/events"
CLOCK = re.compile(r"\d{1,2}(?:[:.]\d{2})?|\b(?:полдень|полночь|noon|midnight)\b", re.IGNORECASE)
FULL_DAY = re.compile(
    r"весь день|целый день|целые сутки|круглосуточно|all[- ]day|whole day|entire day", re.IGNORECASE
)
DURATION = re.compile(r"час|минут|\bhrs?\b|hour|minut|\bmins?\b", re.IGNORECASE)
FREE = re.compile(
    r"не занимать|не занято|не блокиру|свободно|\bfree\b|not busy|do not block|don.t block",
    re.IGNORECASE,
)
MESSAGES = {
    "busy": (
        "Уточните, нужно ли отметить время занятым.",
        "Clarify whether the event should block your time.",
    ),
    "title": ("Укажите одно событие и его название.", "Describe one event and give its title."),
    "interval.date": ("Укажите однозначную дату.", "Specify an unambiguous date."),
    "interval.startsAt": ("Укажите время начала.", "Specify the start time."),
    "interval.endsAt": (
        "Укажите время окончания или длительность.",
        "Specify the end time or duration.",
    ),
    "interval.timeZone": ("Укажите часовой пояс IANA.", "Specify an IANA time zone."),
    "interval": (
        "Уточните интервал и местное время события.",
        "Clarify the interval and local time.",
    ),
    "tasks": (
        "Уточните названия новых и существующих задач и время работы.",
        "Clarify task titles and estimated effort.",
    ),
    "dates": ("Уточните даты в пожеланиях.", "Clarify the dates in your request."),
    "constraints": (
        "Уточните допустимые часы или дневную нагрузку.",
        "Clarify the working hours or daily workload.",
    ),
}


def clarify(lang: str, *fields: str) -> dict[str, object]:
    return {
        "status": "needsClarification",
        "fields": [
            {"field": key, "message": MESSAGES[key][lang == "en"]} for key in dict.fromkeys(fields)
        ],
    }


def evidence(part: str | None, text: str) -> bool:
    return bool(part and part.strip() and part.casefold() in text.casefold())


def event_input(
    draft: EventDraft, text: str, now: datetime, default_zone: str
) -> dict[str, object]:
    if not draft.title:
        raise Ambiguous("title")
    if draft.date is None or not evidence(draft.dateEvidence, text):
        raise Ambiguous("interval.date")
    try:
        if draft.timeZone is not None and not evidence(draft.timeZone, text):
            raise Ambiguous
        tz = zone(draft.timeZone or default_zone)
    except Ambiguous:
        raise Ambiguous("interval.timeZone") from None
    try:
        local_date = day(draft.date, now.astimezone(tz).date())
    except (Ambiguous, ValueError, OverflowError):
        raise Ambiguous("interval.date") from None
    if draft.kind == "allDay":
        if not evidence(draft.allDayEvidence, text) or not FULL_DAY.search(
            draft.allDayEvidence or ""
        ):
            raise Ambiguous("interval.startsAt")
        if draft.start is not None or draft.end is not None or draft.durationMinutes is not None:
            raise Ambiguous("interval")
        interval = {
            "kind": "allDay",
            "startDate": local_date.isoformat(),
            "endDateExclusive": (local_date + timedelta(days=1)).isoformat(),
            "timeZone": tz.key,
        }
    else:
        if (
            draft.kind != "timed"
            or draft.start is None
            or not evidence(draft.startEvidence, text)
            or not CLOCK.search(draft.startEvidence or "")
        ):
            raise Ambiguous("interval.startsAt")
        if (
            not evidence(draft.endEvidence, text)
            or (
                draft.end is None
                and (draft.durationMinutes is None or not DURATION.search(draft.endEvidence or ""))
            )
            or (draft.end is not None and not CLOCK.search(draft.endEvidence or ""))
        ):
            raise Ambiguous("interval.endsAt")
        start = instant(local_date, draft.start, tz)
        if draft.end is not None:
            end = instant(local_date, draft.end, tz)
            if draft.durationMinutes is not None and end.astimezone(UTC) - start.astimezone(
                UTC
            ) != timedelta(minutes=draft.durationMinutes):
                raise Ambiguous("interval")
        elif draft.durationMinutes is not None:
            end = (start.astimezone(UTC) + timedelta(minutes=draft.durationMinutes)).astimezone(tz)
        else:
            raise Ambiguous("interval.endsAt")
        if end.astimezone(UTC) <= start.astimezone(UTC):
            raise Ambiguous("interval")
        interval = {"kind": "timed", "startsAt": start.isoformat(), "endsAt": end.isoformat()}
    if draft.busy is False and not FREE.search(text):
        raise Ambiguous("busy")
    result: dict[str, object] = {
        "title": draft.title,
        "busy": draft.busy is not False,
        "interval": interval,
    }
    if draft.description is not None:
        result["description"] = draft.description
    if draft.locationText is not None:
        result["locationText"] = draft.locationText
    return result


class Planning:
    def __init__(self, nlp: PlanningNlp, planner: PlannerHttp, now: datetime) -> None:
        self.nlp = nlp
        self.planner = planner
        self.now = now

    async def time_zone(self) -> str:
        preference = await self.planner.request("GET", "/api/v1/planner/preferences")
        value = preference.get("timeZone")
        if not isinstance(value, str):
            raise ServiceError("planner_unavailable")
        return value

    async def event(self, text: str, key: str) -> dict[str, object]:
        if not re.fullmatch(r"[A-Za-z0-9._-]{1,128}", key):
            raise ServiceError("invalid_input", 400)
        digest = sha256(text.encode("utf-8")).hexdigest()
        found = await self.planner.request(
            "GET", EVENT_PATH + "/replay", key=key, fingerprint=digest
        )
        if found.get("status") == "created":
            return self.saved_event(found)
        if found != {"status": "missing"}:
            raise ServiceError("planner_unavailable")
        tz = await self.time_zone()
        try:
            draft = await self.nlp.event(text, self.now, zone(tz), self.planner.lang)
            payload = event_input(draft, text, self.now, tz)
        except (Ambiguous, OverflowError, ValueError) as err:
            parsed = str(err)
            return clarify(self.planner.lang, parsed if parsed in MESSAGES else "interval")
        result = await self.planner.request(
            "POST", EVENT_PATH, {"requestHash": digest, "event": payload}, key
        )
        return self.saved_event(result)

    @staticmethod
    def saved_event(result: dict[str, object]) -> dict[str, object]:
        event = result.get("event")
        try:
            if result.get("status") != "created" or not isinstance(event, dict):
                raise ValueError
            UUID(event["id"])
            if not isinstance(event.get("title"), str) or not isinstance(
                event.get("interval"), dict
            ):
                raise TypeError
        except (KeyError, TypeError, ValueError, AttributeError):
            raise ServiceError("planner_unavailable") from None
        return result

    async def proposal(self, request: ProposalRequest) -> dict[str, object]:
        if (
            not timedelta(0) < request.to - request.from_ <= timedelta(days=31)
            or request.to <= self.now
        ):
            raise ServiceError("invalid_input", 400)
        payload: dict[str, object] = {
            "from": request.from_.isoformat(),
            "to": request.to.isoformat(),
        }
        if request.text.strip():
            try:
                tz = zone(await self.time_zone())
                today = self.now.astimezone(tz).date()
                draft = await self.nlp.proposal(
                    request.text.strip(), self.now, tz, self.planner.lang
                )
                if draft.clarifications:
                    return clarify(self.planner.lang, *draft.clarifications)

                def window(value: ClockInterval) -> dict[str, str]:
                    date_ = day(value.date, today)
                    if (value.start is not None) != (value.kind in {"range", "after"}) or (
                        value.end is not None
                    ) != (value.kind in {"range", "before"}):
                        raise Ambiguous("constraints")
                    start = instant(date_, value.start or time.min, tz)
                    end = (
                        instant(date_, value.end, tz)
                        if value.end is not None
                        else instant(date_ + timedelta(days=1), time.min, tz)
                    )
                    if start.astimezone(UTC) >= end.astimezone(UTC):
                        raise Ambiguous("constraints")
                    return {"startsAt": start.isoformat(), "endsAt": end.isoformat()}

                tasks = []
                for task in draft.newTasks:
                    if task.estimatedMinutes is None:
                        return clarify(self.planner.lang, "tasks")
                    due = None
                    if task.due is not None:
                        date_ = day(task.due.date, today)
                        if task.due.time is None:
                            due = {"kind": "date", "date": date_.isoformat(), "timeZone": tz.key}
                        else:
                            due = {
                                "kind": "dateTime",
                                "at": instant(date_, task.due.time, tz).isoformat(),
                                "timeZone": tz.key,
                            }
                    task_payload: dict[str, object] = {
                        "title": task.title,
                        "priority": task.priority,
                        "category": task.category,
                        "estimatedMinutes": task.estimatedMinutes,
                        "due": due,
                    }
                    if evidence(task.subjectHint, request.text):
                        task_payload["subjectHint"] = task.subjectHint
                    tasks.append(task_payload)
                payload.update(
                    {
                        "newTasks": tasks,
                        "existingTitles": draft.existingTitles,
                        "additionalBusyIntervals": [
                            window(w) for w in draft.additionalBusyIntervals
                        ],
                        "allowedWindows": [window(w) for w in draft.allowedWindows],
                        "dailyLimits": [
                            {
                                "date": day(limit.date, today).isoformat() if limit.date else None,
                                "minutes": limit.minutes,
                            }
                            for limit in draft.dailyLimits
                        ],
                    }
                )
            except (Ambiguous, OverflowError, ValueError) as err:
                return clarify(
                    self.planner.lang, "constraints" if str(err) == "constraints" else "dates"
                )
        result = await self.planner.request("POST", "/api/v1/planner/proposals", payload)
        if result.get("status") == "needsClarification":
            return clarify(self.planner.lang, "tasks")
        if result.get("status") != "draft" or not isinstance(result.get("id"), str):
            raise ServiceError("planner_unavailable")
        return {"status": "draft", "proposal": result}
