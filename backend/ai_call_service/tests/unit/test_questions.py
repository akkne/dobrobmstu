from datetime import timedelta
from uuid import uuid4
from zoneinfo import ZoneInfo

import pytest
from conftest import NOW

from ai_call_service.application.questions import Questions
from ai_call_service.domain.errors import ServiceError
from ai_call_service.domain.models import Lesson, Operation, Plan, Snapshot, Teacher


class Planner:
    def __init__(self, plan):
        self.result = plan
        self.calls = 0

    async def plan(self, *args):
        self.calls += 1
        return self.result


class Projections:
    def __init__(self, snapshot, error=None):
        self.snapshot = snapshot
        self.error = error
        self.reads = 0

    async def authorize(self, *args):
        if self.error:
            raise self.error

    async def read(self, *args):
        self.reads += 1
        return self.snapshot


@pytest.mark.parametrize("language,expected", [("ru", "Выберите"), ("en", "Select")])
async def test_missing_group_asks_to_select_after_classification_without_data_read(
    language, expected
):
    planner = Planner(Plan(Operation.NEXT_LESSON))
    projections = Projections(None)
    answer = await Questions(projections, planner, ZoneInfo("Europe/Moscow")).ask(
        uuid4(), None, "Next?", language, NOW
    )
    assert expected in answer.text
    assert answer.action is None and answer.sources == ()
    assert projections.reads == 0 and planner.calls == 1


async def test_denied_group_never_calls_model():
    planner = Planner(Plan(Operation.NEXT_LESSON))
    service = Questions(
        Projections(None, ServiceError("not_found", 404)), planner, ZoneInfo("Europe/Moscow")
    )
    with pytest.raises(ServiceError, match="not_found"):
        await service.ask(uuid4(), "other", "Next?", "en", NOW)
    assert planner.calls == 0


@pytest.mark.parametrize(
    "language,expected", [("ru", "аудитория не указана"), ("en", "room not specified")]
)
async def test_answer_sources_are_only_rows_used_in_text(language, expected):
    snapshot = Snapshot(
        (Lesson("l1", "g1", "Math", NOW, NOW + timedelta(hours=1), None, "t1"),),
        (Teacher("t1", "Ada"), Teacher("unused", "Unused")),
        NOW + timedelta(days=1),
    )
    service = Questions(
        Projections(snapshot),
        Planner(Plan(Operation.NEXT_LESSON_TEACHER)),
        ZoneInfo("Europe/Moscow"),
    )
    answer = await service.ask(uuid4(), "g1", "Who?", language, NOW)
    assert expected in answer.text and "Ada" in answer.text
    assert [(s.kind, s.id) for s in answer.sources] == [("lesson", "l1"), ("teacher", "t1")]
    assert answer.action is None


async def test_known_empty_is_bounded_by_coverage():
    service = Questions(
        Projections(Snapshot((), (), NOW + timedelta(days=1))),
        Planner(Plan(Operation.NEXT_LESSON)),
        ZoneInfo("Europe/Moscow"),
    )
    answer = await service.ask(uuid4(), "g", "Next?", "en", NOW)
    assert "checked interval" in answer.text and "2026-12-10" in answer.text
    assert answer.sources == ()


async def test_unsupported_operation_does_not_read_data():
    projections = Projections(None)
    service = Questions(projections, Planner(Plan(Operation.UNSUPPORTED)), ZoneInfo("UTC"))
    answer = await service.ask(uuid4(), "g", "Delete all classes", "en", NOW)
    assert answer.action is None and not answer.sources and projections.reads == 0


@pytest.mark.parametrize(
    ("operation", "intent", "language", "expected"),
    [
        (Operation.WORKLOAD_PLAN, "workload_plan", "ru", "черновик распределения задач"),
        (Operation.CREATE_EVENT, "create_event", "en", "personal calendar event"),
        (Operation.FEATURE_HELP, "feature_help", "ru", "свободным окнам"),
    ],
)
async def test_personal_planning_requests_route_to_existing_planner_without_reading_group_data(
    operation, intent, language, expected
):
    projections = Projections(None)
    planner = Planner(Plan(operation))
    service = Questions(projections, planner, ZoneInfo("UTC"))

    answer = await service.ask(uuid4(), None, "supported planning request", language, NOW)

    assert expected in answer.text
    assert answer.intent == intent
    assert answer.action is None and answer.sources == ()
    assert projections.reads == 0 and planner.calls == 1


@pytest.mark.parametrize("question", ["", " ", "x" * 2001])
async def test_domain_rejects_bad_question(question):
    service = Questions(Projections(None), Planner(None), ZoneInfo("UTC"))
    with pytest.raises(ServiceError, match="invalid_input"):
        await service.ask(uuid4(), "g", question, "en", NOW)


@pytest.mark.parametrize(
    "question",
    [
        "че у меня по парам завтра",
        "че у меня с расписанием на зватра?",
        "What classes do I have tomorrow?",
        "перечисли все пары",
    ],
)
async def test_whole_day_schedule_lists_each_occurrence_including_repeated_subjects(question):
    day = NOW.date() + timedelta(days=1)
    first = NOW.replace(hour=8, minute=30) + timedelta(days=1)
    lessons = tuple(
        Lesson(
            str(i),
            "g",
            "Алгебра",
            first + timedelta(hours=i * 2),
            first + timedelta(hours=i * 2, minutes=90),
            "101",
            None,
            "Иванов",
        )
        for i in range(4)
    )
    projections = Projections(Snapshot(lessons, (), first + timedelta(days=1), "МТ2-91"))
    planner = Planner(None)
    answer = await Questions(projections, planner, ZoneInfo("Europe/Moscow")).ask(
        uuid4(), "g", question, "ru", NOW, day if question == "перечисли все пары" else None
    )
    assert planner.calls == 0 and answer.schedule_date == day
    assert "МТ2-91" in answer.text and answer.text.count("Алгебра") == 4
    assert len(answer.sources) == 4 and "4. 14:30" in answer.text
