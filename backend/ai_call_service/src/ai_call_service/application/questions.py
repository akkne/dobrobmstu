import re
from datetime import date, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from ai_call_service.application.ports import Planner, Projections, QuestionContext
from ai_call_service.domain.errors import ServiceError
from ai_call_service.domain.models import Answer, Operation, Plan, Source
from ai_call_service.domain.time_advice import TimeAdvice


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
        self,
        user_id: UUID,
        group_id: str | None,
        question: str,
        language: str,
        now: datetime,
        previous_schedule_date: date | None = None,
    ) -> Answer:
        if now.tzinfo is None or not question.strip() or len(question) > 2000:
            raise ServiceError("invalid_input", 400)
        if group_id is not None and (not group_id.strip() or len(group_id) > 128):
            raise ServiceError("invalid_input", 400)
        if self.context is None and group_id is not None:
            await self.projections.authorize(user_id, group_id, now)
        normalized = " ".join(question.casefold().replace("ё", "е").split()).rstrip("?!.")
        if re.fullmatch(
            r"(?:перечисли|покажи|назови) (?:мне )?все (?:пары|занятия)|(?:list|show)(?: me)? all (?:my |the )?(?:classes|lessons)",
            normalized,
        ):
            if previous_schedule_date is None:
                return Answer(
                    local(
                        language,
                        "На какой день показать все пары?",
                        "Which day should I list the classes for?",
                    )
                )
            plan = Plan(Operation.SCHEDULE_ON_DATE, previous_schedule_date)
        else:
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
            if self.context is not None:
                return self.advice_answer(await self.context.time_advice(group_id), language)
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
        if not snapshot.lessons and plan.day is not None:
            return Answer(
                local(
                    language,
                    f"На {plan.day:%d.%m.%Y} в расписании группы занятий нет.",
                    f"There are no classes on the group timetable for {plan.day}.",
                ),
                schedule_date=plan.day,
            )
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
            if plan.day is not None:
                line = f"{len(lines) + 1}. {start:%H:%M}–{end:%H:%M} · {lesson.title} · {room}"
                if lesson.teacher_name:
                    line += (
                        local(language, " · Преподаватель: ", " · Instructor: ")
                        + lesson.teacher_name
                    )
            lines.append(line)
        answer_day = plan.day or snapshot.lessons[0].starts_at.astimezone(self.timezone).date()
        if plan.day is not None:
            group = f" · {snapshot.group_name}" if snapshot.group_name else ""
            heading = local(
                language,
                f"Расписание на {answer_day:%d.%m.%Y}{group}",
                f"Timetable for {answer_day}{group}",
            )
            lines.insert(0, heading + f" ({self.timezone.key})")
        return Answer("\n".join(lines), tuple(sources.values()), schedule_date=answer_day)

    @staticmethod
    def advice_answer(context: TimeAdvice, language: str) -> Answer:
        advice = context.advice
        zone = ZoneInfo(advice.time_zone)
        lines = [
            local(language, "План на ближайшие 48 часов", "Plan for the next 48 hours")
            + f" ({zone.key})"
        ]
        if context.group_name:
            lines.append(
                local(
                    language,
                    f"Учтены пары группы {context.group_name} и ваш личный календарь.",
                    f"I checked the timetable for {context.group_name} and your personal calendar.",
                )
            )
        else:
            lines.append(
                local(
                    language,
                    "Расчёт по личному календарю. Учебная группа не выбрана.",
                    "Based on your personal calendar. No study group is selected.",
                )
            )
        if advice.task_count:
            lines.append(
                local(
                    language,
                    f"Задач, которым ещё нужно время: {advice.task_count}.",
                    f"Tasks that still need time: {advice.task_count}.",
                )
            )
            if advice.nearest_due_at:
                due = advice.nearest_due_at.astimezone(zone)
                lines.append(
                    local(
                        language,
                        f"Ближайший срок среди них — {due:%d.%m %H:%M}.",
                        f"The earliest deadline is {due:%Y-%m-%d %H:%M}.",
                    )
                )
        else:
            lines.append(
                local(
                    language,
                    "Задач, для которых нужно выделить время, пока нет.",
                    "There are no tasks that still need a study block.",
                )
            )
        for slot in advice.suggestions:
            start = slot.starts_at.astimezone(zone)
            end = slot.ends_at.astimezone(zone)
            activity = slot.title or local(
                language,
                "повторите материал последней пары",
                "review the material from your last class",
            )
            lines.append(f"• {start:%d.%m %H:%M}–{end:%H:%M} — {activity}.")
        if not advice.suggestions:
            lines.append(
                local(
                    language,
                    "Подходящего блока в пределах выбранных часов и сроков нет. Проверьте ближайший срок и доступные часы в планировщике.",
                    "No block fits your study hours and deadlines. Review your next deadline and availability in the planner.",
                )
            )
        elif advice.break_minutes:
            lines.append(
                local(
                    language,
                    f"Между учебными блоками оставляйте {advice.break_minutes} мин на перерыв.",
                    f"Leave {advice.break_minutes} min between study blocks.",
                )
            )
        if advice.remaining_minutes:
            lines.append(
                local(
                    language,
                    f"В этот период не поместилось ещё {advice.remaining_minutes} мин работы.",
                    f"Another {advice.remaining_minutes} min of work did not fit in this period.",
                )
            )
        source = Source(
            "planner",
            "time-advice",
            None,
            href="/planner",
            label=local(language, "Открыть планировщик", "Open planner"),
        )
        return Answer("\n".join(lines), (source,), intent="workload_plan")

    @staticmethod
    def select_group(language: str) -> Answer:
        return Answer(local(language, "Выберите учебную группу.", "Select a study group."))

    async def plan(self, question: str, now: datetime, language: str) -> Plan:
        normalized = " ".join(question.casefold().replace("ё", "е").split()).rstrip("?!.")

        if re.fullmatch(
            r"как (?:мне )?(?:лучше )?(?:распределить|распланировать|организовать) (?:сво[её] )?время|"
            r"how (?:can|should|do) i (?:best |better )?(?:manage|plan|organize|allocate) my time",
            normalized,
        ):
            return Plan(Operation.WORKLOAD_PLAN)
        dated = re.fullmatch(
            r"(?:(?:что|че) (?:там )?(?:у меня )?(?:по парам|с (?:парами|расписанием))|(?:какие|все) (?:у меня )?(?:пары|занятия)|расписание|"
            r"(?:покажи|перечисли) (?:мне )?(?:все )?(?:пары|расписание)) (?:у меня )?(?:на )?(сегодня|завтра|зватра)|"
            r"(?:what(?:'s| is) (?:on )?my (?:schedule|timetable)|what (?:classes|lessons) do i have|(?:list|show) (?:all )?my classes) (?:for )?(today|tomorrow)",
            normalized,
        )
        if dated:
            today = now.astimezone(self.timezone).date()
            return Plan(
                Operation.SCHEDULE_ON_DATE,
                today + timedelta(days=(dated[1] or dated[2]) not in {"сегодня", "today"}),
            )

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
