"""Grounded session-scoped assistant logic implementing POST /api/v1/assistant/questions."""

from __future__ import annotations

import re
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from portal_service.application.ports import Clock, PortalRepository, ScheduleCatalog
from portal_service.domain.errors import Language, NotFoundError
from portal_service.domain.models import (
    AssistantAction,
    AssistantResponse,
    AssistantSource,
    Caller,
)

MONTHS_RU = (
    "",
    "января",
    "февраля",
    "марта",
    "апреля",
    "мая",
    "июня",
    "июля",
    "августа",
    "сентября",
    "октября",
    "ноября",
    "декабря",
)


def _format_day_short(day_iso: str, today_iso: str, lang: Language) -> str:
    if day_iso == today_iso:
        return "Today" if lang == "en" else "Сегодня"
    dt = datetime.fromisoformat(day_iso)
    if lang == "en":
        return dt.strftime("%b %-d")
    return f"{dt.day} {MONTHS_RU[dt.month]}"


class AssistantService:
    """Answers student/teacher questions from verified schedule, tasks, rooms, and directory."""

    def __init__(
        self, catalog: ScheduleCatalog, repo: PortalRepository, clock: Clock, tz: ZoneInfo
    ) -> None:
        self._catalog = catalog
        self._repo = repo
        self._clock = clock
        self._tz = tz

    def answer(
        self,
        *,
        caller: Caller,
        question: str,
        group_id: str | None,
        lang: Language,
    ) -> AssistantResponse:
        """Compute grounded assistant reply using caller permissions and fresh data."""
        q_lower = question.strip().lower()
        now = self._clock.now().astimezone(self._tz)
        today_iso = now.date().isoformat()

        # Malfunction / facility issue -> draft support ticket (explicit confirmation required)
        if re.search(
            r"не работа|сломал|неисправ|почин|протек|проектор.*не|микрофон.*не|broken|malfunction|repair|issue",
            q_lower,
        ):
            room = next(
                (
                    r
                    for r in self._catalog.list_rooms()
                    if r.label.lower() in q_lower or r.id.lower() in q_lower
                ),
                None,
            )
            loc = (
                f"{room.label} ({room.building_en if lang == 'en' else room.building_ru})"
                if room
                else ("Не указано в запросе" if lang == "ru" else "Not specified")
            )
            text = (
                f"Prepared a support request draft for room {loc}. Review the details and confirm submission."
                if lang == "en"
                else f"Подготовил черновик обращения в техническую службу (место: {loc}). Проверьте данные и подтвердите отправку."
            )
            sources = (AssistantSource(kind="room", id=room.id, label=room.label),) if room else ()
            return AssistantResponse(
                text=text,
                sources=sources,
                action=AssistantAction(
                    kind="create_ticket",
                    service="IT / Техническая служба"
                    if lang == "ru"
                    else "IT & Facilities Support",
                    location=loc,
                    description=question.strip(),
                ),
            )

        # Room lookup
        room_match = next(
            (
                r
                for r in self._catalog.list_rooms()
                if r.label.lower() in q_lower or r.id.lower() in q_lower
            ),
            None,
        )
        if room_match:
            building = room_match.building_en if lang == "en" else room_match.building_ru
            text = (
                f"Room {room_match.label}: {building}, capacity {room_match.capacity}."
                if lang == "en"
                else f"Аудитория {room_match.label}: {building}, вместимость {room_match.capacity} мест."
            )
            return AssistantResponse(
                text=text,
                sources=(AssistantSource(kind="room", id=room_match.id, label=room_match.label),),
            )

        # Tasks / deadlines
        if re.search(r"сда|зада|дз|дедлайн|due|task|homework", q_lower):
            tasks = [t for t in self._repo.list_tasks(caller.id) if not t.done and t.due_date]
            tasks.sort(key=lambda t: t.due_date or "9999-12-31")
            if not tasks:
                return AssistantResponse(
                    text="All tasks are complete." if lang == "en" else "Все задачи выполнены.",
                    sources=(AssistantSource(kind="study", id="study"),),
                )
            first = tasks[0]
            due_str = _format_day_short(first.due_date or today_iso, today_iso, lang)
            text = (
                f"Next due task: {first.title} — due {due_str}."
                if lang == "en"
                else f"Ближайшая задача: {first.title} — сдать до {due_str}."
            )
            return AssistantResponse(
                text=text,
                sources=(AssistantSource(kind="task", id=first.id, label=first.title),),
            )

        # Schedule questions require a selected/valid group
        effective_group = (
            group_id if group_id is not None else self._repo.get_selected_group(caller.id)
        )
        if not effective_group:
            return AssistantResponse(
                text=(
                    "Please choose a study group in Settings to view the timetable."
                    if lang == "en"
                    else "Выберите учебную группу в настройках, чтобы я мог подсказать расписание."
                )
            )

        group_info = self._catalog.get_group(effective_group)
        if group_info is None:
            raise NotFoundError(
                "Группа не найдена или недоступна.",
                "Study group was not found or is inaccessible.",
            )

        range_from = now - timedelta(days=2)
        range_to = now + timedelta(days=14)
        lessons = [
            lesson
            for lesson in self._catalog.get_lessons(group_info.id, range_from, range_to)
            if lesson.status != "cancelled"
        ]

        # Specific subject or teacher match
        words = re.findall(r"[а-яёa-z0-9]{5,}", q_lower)
        named = next(
            (
                lesson
                for lesson in lessons
                if any(
                    any(
                        len(part) >= 5 and part[:5] == w[:5]
                        for part in re.split(r"[^а-яёa-z0-9]+", lesson.title.lower())
                    )
                    for w in words
                )
            ),
            None,
        )
        if named is None:
            upcoming = [
                lesson
                for lesson in lessons
                if datetime.fromisoformat(lesson.starts_at).astimezone(self._tz) >= now
            ]
            upcoming.sort(key=lambda item: item.starts_at)
            target = upcoming[0] if upcoming else None
        else:
            target = named

        if target is None:
            return AssistantResponse(
                text=(
                    f"No upcoming classes found for {group_info.name} in the checked interval."
                    if lang == "en"
                    else f"В проверенном интервале для группы {group_info.name} предстоящих занятий нет."
                ),
                sources=(),
            )

        start_dt = datetime.fromisoformat(target.starts_at).astimezone(self._tz)
        end_dt = datetime.fromisoformat(target.ends_at).astimezone(self._tz)
        day_lbl = _format_day_short(start_dt.date().isoformat(), today_iso, lang)
        time_lbl = f"{start_dt.strftime('%H:%M')}–{end_dt.strftime('%H:%M')}"

        if target.room is None:
            room_text = (
                "room is not specified (online)"
                if lang == "en"
                else "аудитория не указана (онлайн)"
            )
        else:
            room_text = target.room

        if re.search(r"преподавател|кто вед|teacher|instructor", q_lower):
            teacher_str = target.teacher or (
                "instructor is not listed" if lang == "en" else "преподаватель не указан"
            )
            text = (
                f"{target.title}: {day_lbl}, {time_lbl}, {room_text}. Instructor: {teacher_str}."
                if lang == "en"
                else f"{target.title}: {day_lbl}, {time_lbl}, {room_text}. Преподаватель: {teacher_str}."
            )
        else:
            prefix = "" if named else ("Next class — " if lang == "en" else "Следующая пара — ")
            text = f"{prefix}{target.title}: {day_lbl}, {time_lbl}, {room_text}."

        return AssistantResponse(
            text=text,
            sources=(
                AssistantSource(
                    kind="lesson",
                    id=target.id,
                    group_id=group_info.id,
                    starts_at=target.starts_at,
                    label=group_info.name,
                ),
            ),
        )
