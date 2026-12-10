import os
from dataclasses import replace
from datetime import datetime
from zoneinfo import ZoneInfo

import httpx
import pytest

from ai_call_service.infrastructure.ollama import OllamaPlanner
from ai_call_service.planning.nlp import PlanningNlp
from ai_call_service.planning.service import event_input


async def test_real_candidate_metadata_schema_and_ru_en(settings):
    url = os.getenv("AI_LIVE_OLLAMA_URL")
    if not url:
        pytest.skip("Set AI_LIVE_OLLAMA_URL to explicitly evaluate a local candidate")
    settings = replace(
        settings,
        llm_url=url,
        model=os.getenv("LLM_MODEL", "qwen3.5:4b"),
        context_provider=os.getenv("AI_CONTEXT_PROVIDER", settings.context_provider),
    )
    async with httpx.AsyncClient(trust_env=False) as client:
        await OllamaPlanner(client, settings).check()


@pytest.mark.parametrize(
    ("lang", "text", "starts_at", "ends_at"),
    [
        (
            "ru",
            "Завтра с 18:00 до 19:30 тренировка в спортзале",
            "2026-12-11T18:00:00+03:00",
            "2026-12-11T19:30:00+03:00",
        ),
        (
            "en",
            "Training at the gym tomorrow from 18:00 to 19:30",
            "2026-12-11T18:00:00+03:00",
            "2026-12-11T19:30:00+03:00",
        ),
    ],
)
async def test_real_candidate_extracts_local_event_with_exact_evidence(
    settings, lang, text, starts_at, ends_at
):
    url = os.getenv("AI_LIVE_OLLAMA_URL")
    if not url:
        pytest.skip("Set AI_LIVE_OLLAMA_URL to explicitly evaluate a local candidate")
    settings = replace(settings, llm_url=url, model=os.getenv("LLM_MODEL", "qwen3.5:4b"))
    zone = ZoneInfo("Europe/Moscow")
    now = datetime(2026, 12, 10, 12, tzinfo=zone)
    async with httpx.AsyncClient(trust_env=False) as client:
        nlp = PlanningNlp(OllamaPlanner(client, settings))
        draft = await nlp.event(text, now, zone, lang)
    assert event_input(draft, text, now, zone.key)["interval"] == {
        "kind": "timed",
        "startsAt": starts_at,
        "endsAt": ends_at,
    }


@pytest.mark.parametrize(
    ("lang", "text", "subject"),
    [
        (
            "ru",
            "Дисциплина «Физика». Создай задачу подготовки к экзамену на 45 минут, срок завтра.",
            "Физика",
        ),
        (
            "en",
            "Course: Physics. Create a 45-minute exam preparation task due tomorrow.",
            "Physics",
        ),
    ],
)
async def test_real_candidate_classifies_exam_preparation_and_copies_subject(
    settings, lang, text, subject
):
    url = os.getenv("AI_LIVE_OLLAMA_URL")
    if not url:
        pytest.skip("Set AI_LIVE_OLLAMA_URL to explicitly evaluate a local candidate")
    settings = replace(settings, llm_url=url, model=os.getenv("LLM_MODEL", "qwen3.5:4b"))
    zone = ZoneInfo("Europe/Moscow")
    now = datetime(2026, 12, 10, 12, tzinfo=zone)
    async with httpx.AsyncClient(trust_env=False) as client:
        draft = await PlanningNlp(OllamaPlanner(client, settings)).proposal(text, now, zone, lang)
    assert not draft.clarifications
    assert len(draft.newTasks) == 1
    assert draft.newTasks[0].category == "prep"
    assert draft.newTasks[0].estimatedMinutes == 45
    assert draft.newTasks[0].subjectHint == subject
