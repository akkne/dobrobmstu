import re
from datetime import datetime
from uuid import UUID
from zoneinfo import ZoneInfo

from ai_call_service.application.ports import Library, Planner, Projections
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
        library: Library | None = None,
    ) -> None:
        self.projections = projections
        self.planner = planner
        self.timezone = timezone
        self.library = library

    async def ask(
        self, user_id: UUID, group_id: str | None, question: str, language: str, now: datetime
    ) -> Answer:
        if now.tzinfo is None or not question.strip() or len(question) > 2000:
            raise ServiceError("invalid_input", 400)
        if group_id is not None and (not group_id.strip() or len(group_id) > 128):
            raise ServiceError("invalid_input", 400)
        if self.library is None:
            if group_id is None:
                return self.select_group(language)
            await self.projections.authorize(user_id, group_id, now)
        plan = await self.plan(question, now, language)
        if plan.operation == Operation.LIBRARY_SEARCH and self.library is not None:
            if (
                plan.query is None
                or not plan.query.strip()
                or len(plan.query) > 256
                or plan.day is not None
            ):
                raise ServiceError("model_invalid_response")
            return await self.library_answer(self.library, plan.query.strip(), language)
        if plan.operation in {Operation.UNSUPPORTED, Operation.LIBRARY_SEARCH}:
            return Answer(
                local(
                    language,
                    "Спросите о занятиях или расписании. Для поиска книг введите «Каталог: название или автор»."
                    if self.library is not None
                    else "Доступны вопросы о занятиях и расписании.",
                    "Ask about classes or schedules. For books, enter ‘Library: title or author’."
                    if self.library is not None
                    else "Questions about classes and schedules are supported.",
                )
            )
        if group_id is None:
            return self.select_group(language)
        if self.library is not None:
            await self.projections.authorize(user_id, group_id, now)
        if (plan.operation == Operation.SCHEDULE_ON_DATE) != (plan.day is not None):
            raise ServiceError("model_invalid_response")
        snapshot = await self.projections.read(user_id, group_id, plan, now)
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
                group_id,
                lesson.starts_at,
                label=lesson.title if self.library is not None else None,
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
                        group_id,
                        href=f"/api/v1/teachers/{teacher.id}" if self.library is not None else None,
                        label=teacher.display_name if self.library is not None else None,
                    )
                else:
                    line += local(language, " Преподаватель не указан.", " Teacher not specified.")
            lines.append(line)
        return Answer("\n".join(lines), tuple(sources.values()))

    @staticmethod
    def select_group(language: str) -> Answer:
        return Answer(local(language, "Выберите учебную группу.", "Select a study group."))

    async def plan(self, question: str, now: datetime, language: str) -> Plan:
        normalized = " ".join(
            question.casefold().replace("ё", "е").split()
        ).rstrip("?!.")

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

        if self.library is not None:
            prefix, _, terms = question.strip().partition(":")
            if prefix.casefold() in {"каталог", "library", "isbn"}:
                if not terms.strip() or len(terms.strip()) > 256:
                    raise ServiceError("invalid_input", 400)
                return Plan(Operation.LIBRARY_SEARCH, query=terms.strip())
        return await self.planner.plan(question, now.astimezone(self.timezone), language)

    @staticmethod
    async def library_answer(library: Library, query: str, language: str) -> Answer:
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
