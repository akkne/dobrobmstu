import os
from dataclasses import replace

import httpx
import pytest

from ai_call_service.infrastructure.ollama import OllamaPlanner


async def test_real_candidate_metadata_schema_and_ru_en(settings):
    url = os.getenv("AI_LIVE_OLLAMA_URL")
    if not url:
        pytest.skip("Set AI_LIVE_OLLAMA_URL to explicitly evaluate a local candidate")
    settings = replace(settings, llm_url=url, model=os.getenv("LLM_MODEL", "qwen3.5:4b"))
    async with httpx.AsyncClient(trust_env=False) as client:
        await OllamaPlanner(client, settings).check()
