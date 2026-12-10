from collections.abc import Awaitable, Callable
from datetime import datetime
from uuid import UUID
from zoneinfo import ZoneInfo

from ai_call_service.application.ports import Planner, Projections
from ai_call_service.domain.errors import ServiceError
from ai_call_service.domain.models import Answer, Operation, Source


def local(language: str, ru: str, en: str) -> str:
    return en if language == "en" else ru


class Questions:
    def __init__(self, projections: Projections, planner: Planner, timezone: ZoneInfo) -> None:
        self.projections = projections
        self.planner = planner
        self.timezone = timezone

    async def ask(
        self,
        user_id: UUID,
        group_id: str | None,
        question: str,
        language: str,
        now: datetime,
        check_model: Callable[[], Awaitable[None]] | None = None,
    ) -> Answer:
        if now.tzinfo is None or not question.strip() or len(question) > 2000:
            raise ServiceError("invalid_input", 400)
        if group_id is None:
            return Answer(local(language, "Выберите учебную группу.", "Select a study group."))
        if not group_id.strip() or len(group_id) > 128:
            raise ServiceError("invalid_input", 400)
        await self.projections.authorize(user_id, group_id, now)
        if check_model is not None:
            await check_model()
        plan = await self.planner.plan(question, now.astimezone(self.timezone), language)
        if plan.operation == Operation.UNSUPPORTED:
            return Answer(
                local(
                    language,
                    "Доступны вопросы о занятиях и расписании.",
                    "Questions about classes and schedules are supported.",
                )
            )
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
            sources[("lesson", lesson.id)] = Source("lesson", lesson.id, group_id, lesson.starts_at)
            if plan.operation == Operation.NEXT_LESSON_TEACHER:
                teacher = teachers.get(lesson.teacher_id or "")
                if teacher:
                    line += (
                        local(language, " Преподаватель: ", " Teacher: ")
                        + teacher.display_name
                        + "."
                    )
                    sources[("teacher", teacher.id)] = Source("teacher", teacher.id, group_id)
                else:
                    line += local(language, " Преподаватель не указан.", " Teacher not specified.")
            lines.append(line)
        return Answer("\n".join(lines), tuple(sources.values()))
