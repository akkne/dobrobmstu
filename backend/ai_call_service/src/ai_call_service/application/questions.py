import re
from datetime import datetime
from uuid import UUID
from zoneinfo import ZoneInfo

from ai_call_service.application.ports import Planner, Projections, QuestionContext
from ai_call_service.domain.errors import ServiceError
from ai_call_service.domain.models import Answer, Operation, Plan, Source


def local(language: str, ru: str, en: str) -> str:
    return en if language == "en" else ru


class Questions:
    def __init__(
        self,
        projections: Projections,
        planner: Planner,
        timezone: ZoneInfo,
        context: QuestionContext | None = None,
    ) -> None:
        self.projections = projections
        self.planner = planner
        self.timezone = timezone
        self.context = context

    async def ask(
        self, user_id: UUID, group_id: str | None, question: str, language: str, now: datetime
    ) -> Answer:
        if now.tzinfo is None or not question.strip() or len(question) > 2000:
            raise ServiceError("invalid_input", 400)
        if group_id is not None and (not group_id.strip() or len(group_id) > 128):
            raise ServiceError("invalid_input", 400)
        if self.context is None and group_id is not None:
            await self.projections.authorize(user_id, group_id, now)
        plan = await self.plan(question, now, language)
        if plan.operation == Operation.LIBRARY_SEARCH and self.context is not None:
            if (
                plan.query is None
                or not plan.query.strip()
                or len(plan.query) > 256
                or plan.day is not None
            ):
                raise ServiceError("model_invalid_response")
            return await self.library_answer(self.context, plan.query.strip(), language)
        if plan.operation == Operation.WORKLOAD_PLAN:
            return Answer(
                local(
                    language,
                    "Подготовлю черновик распределения задач с учётом сроков, расписания и свободного времени. Откройте планировщик, чтобы проверить блоки и подтвердить выбранные.",
                    "I can draft a workload plan around your deadlines, timetable and free time. Open the planner to review the suggested blocks and confirm your selection.",
                ),
                intent="workload_plan",
            )
        if plan.operation == Operation.CREATE_EVENT:
            return Answer(
                local(
                    language,
                    "Помогу добавить личное событие в календарь. Уточните дату и время, затем проверьте его перед сохранением.",
                    "I can add a personal calendar event. Provide its date and time, then review it before saving.",
                ),
                intent="create_event",
            )
        if plan.operation == Operation.FEATURE_HELP:
            return Answer(
                local(
                    language,
                    "Планировщик распределяет учебные задачи по срокам, расписанию и свободным окнам. Вы проверяете черновик и подтверждаете только выбранные блоки. Личные события можно добавить текстом.",
                    "The planner schedules study tasks around deadlines, your timetable and free time. You review the draft and confirm only the blocks you choose. You can also add personal events in natural language.",
                ),
                intent="feature_help",
            )
        if plan.operation in {Operation.UNSUPPORTED, Operation.LIBRARY_SEARCH}:
            return Answer(
                local(
                    language,
                    "Могу помочь с расписанием, поиском книг, распределением учебной нагрузки и личными событиями.",
                    "I can help with schedules, library searches, workload planning and personal events.",
                )
            )
        if (plan.operation == Operation.SCHEDULE_ON_DATE) != (plan.day is not None):
            raise ServiceError("model_invalid_response")
        if self.context is not None:
            try:
                snapshot = await self.context.read(user_id, group_id, plan, now)
            except ServiceError as error:
                if error.code == "group_required":
                    return self.select_group(language)
                raise
        elif group_id is not None:
            snapshot = await self.projections.read(user_id, group_id, plan, now)
        else:
            return self.select_group(language)
        if not snapshot.lessons:
            until = snapshot.coverage_end.astimezone(self.timezone).isoformat()
            return Answer(
                local(
                    language,
                    f"Занятий в проверенном интервале до {until} нет.",
                    f"No classes in the checked interval ending {until}.",
                )
            )
        teachers = {teacher.id: teacher for teacher in snapshot.teachers}
        sources: dict[tuple[str, str], Source] = {}
        lines: list[str] = []
        for lesson in snapshot.lessons:
            start = lesson.starts_at.astimezone(self.timezone)
            end = lesson.ends_at.astimezone(self.timezone)
            room = lesson.room or local(language, "аудитория не указана", "room not specified")
            line = (
                f"{lesson.title}: {start:%Y-%m-%d %H:%M}–{end:%H:%M} ({self.timezone.key}), {room}."
            )
            sources[("lesson", lesson.id)] = Source(
                "lesson",
                lesson.id,
                lesson.group_id,
                lesson.starts_at,
                label=lesson.title if self.context is not None else None,
            )
            if plan.operation == Operation.NEXT_LESSON_TEACHER:
                teacher = teachers.get(lesson.teacher_id or "")
                if teacher:
                    line += (
                        local(language, " Преподаватель: ", " Teacher: ")
                        + teacher.display_name
                        + "."
                    )
                    sources[("teacher", teacher.id)] = Source(
                        "teacher",
                        teacher.id,
                        lesson.group_id,
                        href=f"/api/v1/teachers/{teacher.id}" if self.context is not None else None,
                        label=teacher.display_name if self.context is not None else None,
                    )
                elif lesson.teacher_name:
                    line += (
                        local(language, " Преподаватель: ", " Teacher: ")
                        + lesson.teacher_name
                        + "."
                    )
                else:
                    line += local(language, " Преподаватель не указан.", " Teacher not specified.")
            lines.append(line)
        return Answer("\n".join(lines), tuple(sources.values()))

    @staticmethod
    def select_group(language: str) -> Answer:
        return Answer(local(language, "Выберите учебную группу.", "Select a study group."))

    async def plan(self, question: str, now: datetime, language: str) -> Plan:
        normalized = " ".join(question.casefold().replace("ё", "е").split()).rstrip("?!.")

        if re.fullmatch(
            r"(?:когда|какая|во сколько|где) "
            r"(?:(?:у меня|моя) )?"
            r"(?:ближайшая|следующая|предстоящая) пара",
            normalized,
        ):
            return Plan(Operation.NEXT_LESSON)

        if re.fullmatch(
            r"кто (?:ведет|будет вести) "
            r"(?:(?:у меня|мою) )?"
            r"(?:ближайшую|следующую|предстоящую) пару",
            normalized,
        ):
            return Plan(Operation.NEXT_LESSON_TEACHER)

        if self.context is not None:
            prefix, _, terms = question.strip().partition(":")
            if prefix.casefold() in {"каталог", "library", "isbn"}:
                if not terms.strip() or len(terms.strip()) > 256:
                    raise ServiceError("invalid_input", 400)
                return Plan(Operation.LIBRARY_SEARCH, query=terms.strip())
        return await self.planner.plan(question, now.astimezone(self.timezone), language)

    @staticmethod
    async def library_answer(library: QuestionContext, query: str, language: str) -> Answer:
        books = await library.search_library(query)
        if not books:
            return Answer(
                local(
                    language,
                    "В подключённой подборке НТБ ничего не найдено.",
                    "No matches in the connected BMSTU Library collection.",
                )
            )
        lines = [
            local(
                language, "Найдено в подборке НТБ МГТУ:", "Found in the BMSTU Library collection:"
            )
        ]
        sources = []
        for book in books:
            description = f"{book.title} — {', '.join(book.authors)}"
            if book.year is not None:
                description += f", {book.year}"
            if book.isbn:
                description += f" · ISBN {book.isbn}"
            lines.append(description)
            sources.append(Source("book", book.id, None, href=book.url, label=book.title))
        return Answer("\n".join(lines), tuple(sources))
