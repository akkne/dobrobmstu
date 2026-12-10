# Проверки AI Context

`dotnet build backend/ai_context/AiContext.slnx` собирает внутренний сервис. Интеграционный тест AI Call использует настоящий AI Context, SSO и PostgreSQL. Он проверяет доступ с bearer и cookie, фактические источники, обработку устаревшего, отсутствующего и пустого контекста и отзыв сессии. Ollama заменяется планом в тестовом процессе.

Подготовьте отдельный PostgreSQL с базой, имя которой заканчивается на `_test`, отдельный SSO с тестовой учётной записью и AI Context, читающий эту БД. Тест перезаписывает проекции. `AI_TEST_DATABASE_URL` содержит DSN SQLAlchemy. `AI_CONTEXT_TEST_URL` и `AI_CONTEXT_TEST_SSO_URL` указывают на тестовые HTTP origins. Задайте свои тестовые значения `AI_CONTEXT_SERVICE_TOKEN`, `AI_CONTEXT_TEST_EMAIL` и `AI_CONTEXT_TEST_PASSWORD`.

```sh
cd backend/ai_call_service
pytest -q tests/integration/test_ai_context_live.py
```

[Ручная HTTP-проверка](integration/access.http).
