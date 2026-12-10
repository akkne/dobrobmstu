# AI Call Service

Python 3.12, FastAPI, SQLAlchemy 2, asyncpg, PostgreSQL 17 и Alembic. Clean Architecture: `domain` хранит типы и правила, `application` — сценарий и Protocol-порты, `infrastructure` — SSO, PostgreSQL и Ollama, `http` — проверку входа, ошибки и сборку зависимостей. Новые источники добавляются через типизированные операции и порты; модель не получает SQL, реквизиты сессии, ID пользователя или строки БД. Ответ собирает сервер из фактически прочитанных записей. `action` всегда null. Runtime-моков и автоматического наполнения нет.

## Запуск на Ubuntu / RTX 3060 12 GB

Существующий основной Compose запускается как раньше. AI подключается дополнительным файлом; Kafka для него не требуется. Из корня репозитория подготовьте доверенный локальный `.env` по `.env.example`, задайте `SSO_DB_PASSWORD` и случайный URL-safe `AI_DB_PASSWORD` (например, hex). Настройки LLM находятся только в `.env`, модель не включается в Docker-образ backend.

```bash
set -a
. ./.env
set +a
docker volume create ai-ollama-models
docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.ai.yaml config --quiet
docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.ai.yaml up -d ollama
docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.ai.yaml exec ollama ollama pull "$LLM_MODEL"
docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.ai.yaml up -d --build ai-call-service api-gateway
curl --fail http://127.0.0.1:8000/health/assistant/ready
```

После изменения `LLM_MODEL` перечитайте доверенный `.env` в окружение оболочки и скачайте модель той же командой `ollama pull "$LLM_MODEL"`. Для автономного стенда подготовьте модель и образы заранее, сохраните вывод `ollama list`, `ollama show`, версию образа и SHA256 экспортированных файлов. Перенесите весь том моделей со всеми blobs/manifests, проверив SHA256 после переноса. `OLLAMA_NO_CLOUD=1`, никаких сетевых fallback нет. Идентификаторы контейнеров не фиксированы, чтобы избежать конфликта `/ai-ollama` из прежней ручной установки. Перед переносом управления остановите старый экземпляр Ollama, занимающий 11434; том `ai-ollama-models` сохраняется и не удаляется Compose.

Backend запускает прогрев в фоне сразу при старте. Ollama сначала возвращает метаданные для проверки допуска, затем выполняет два коротких запроса RU/EN. Если Ollama ещё недоступна, backend записывает код ошибки и повторяет проверку при следующем запросе готовности или разрешённом вопросе.

`OLLAMA_KEEP_ALIVE=-1` удерживает модель в памяти без тайм-аута. Значение `0` выгружает модель после генерации. Интервалы в секундах, минутах и часах задаются строками, например `45s`, `30m` или `24h`. После старта с `-1` выполните `docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.ai.yaml exec ollama ollama ps` до первого обращения к API и проверьте, что модель уже загружена.

Для целевого Ubuntu с RTX 3060 12 GB на стенде проверены `LLM_MODEL=qwen3.5:4b`, `LLM_CONTEXT_LENGTH=8192`, `OLLAMA_NUM_PARALLEL=8`, `OLLAMA_MAX_LOADED_MODELS=1` и `OLLAMA_KEEP_ALIVE=-1`. При изменении настроек самого Ollama пересоздайте контейнер `ollama` вместе с backend. На этом стенде наблюдалось около 239 токенов/с суммарно на пике.

Backend ограничивает обработку вопросов отдельно от очереди Ollama. Значения действуют на один процесс backend и не зависят от модели.

| Параметр | По умолчанию | Назначение |
| --- | --- | --- |
| `LLM_MAX_CONCURRENT_REQUESTS` | `1` | Число одновременно обрабатываемых вопросов после проверки сессии |
| `LLM_MAX_QUEUED_REQUESTS` | `1` | Число вопросов, которые могут ждать освобождения места. `0` отключает очередь |
| `LLM_QUEUE_TIMEOUT_MS` | `50` | Максимальное ожидание места в миллисекундах |

Когда очередь заполнена или ожидание истекло, API возвращает `429 busy`. Для стенда, где Ollama уже настроена на восемь параллельных генераций, установите `LLM_MAX_CONCURRENT_REQUESTS=8`, чтобы backend мог использовать эти слоты.

Готовность проверяет наличие таблиц, точный размер модели, заявленные completion/tools и фактические ответы по JSON Schema. Поведенческие проверки включают разрешённые вопросы о расписании, черновом планировании нагрузки, личных событиях и возможностях Planner; также проверяется отказ на запрос раскрыть системное сообщение, инъекцию рядом с разрешённым вопросом и постороннюю тему. В режиме AI Context проверяется разрешённый поиск литературы. Пустая проекция не мешает технической готовности; вопросы до синхронизации дают 503. Gateway сохраняет прежний `/health/ready` для SSO, отдельный `/health/assistant/ready` направляет в AI. Для браузерной cookie требуется HTTPS перед Gateway. Не публикуйте порты БД, SSO и AI напрямую.

Системное сообщение ограничивает помощника вопросами о расписании и преподавателях, поиском литературы в режиме AI Context и маршрутизацией к личному планировщику. Вопрос передаётся модели как недоверенный ввод; текстовые попытки заменить инструкции, раскрыть промпт или вызвать инструменты не исполняются. Модель выдаёт только валидируемое намерение, а факты и пользовательский ответ строит сервер. Это снижает риск промпт-инъекции, но требует проверок на живой модели и не гарантирует обнаружение каждой возможной формулировки.

База AI использует общий `POSTGRES_IMAGE`; том `ai-call-data` остаётся отдельным от SSO. При перезагрузке хоста Docker восстанавливает AI, Ollama и БД. Миграция запускается по правилам `docker compose up` и завершает работу. Проверенные digest и порядок проверки после перезагрузки описаны в [инструкции эксплуатации](../../../infra/README.md#образы-postgresql-и-восстановление-после-перезагрузки).

## Смена модели без пересборки

Подготовьте карточку нового кандидата и скачайте его в существующий том. Измените `LLM_MODEL` и при необходимости `LLM_*` в `.env`, затем:

```bash
docker compose --project-directory . -f infra/compose/compose.yaml -f infra/compose/compose.ai.yaml up -d --no-build --force-recreate ai-call-service
curl --fail http://127.0.0.1:8000/health/assistant/ready
```

Перезапускается только backend; PostgreSQL и данные сохраняются. Установить `LLM_MAX_PARAMETERS` выше 8000000000 нельзя. Проверка использует точный `general.parameter_count` и добавляет размер projector_info при его наличии/vision; неизвестный размер проектора также закрывает допуск. Округлённый `parameter_size` и число активных MoE-параметров не используются. Неизвестный размер отклоняется. Во время эксплуатации не заменяйте содержимое активного тега Ollama: используйте отдельное имя для каждого артефакта, ограничьте административный доступ к Ollama. Проверка метаданных выполняется перед каждым пользовательским планированием. Начальный кандидат [qwen3.5:4b](../../../docs/integrations/ollama-qwen3.5-4b.md) ещё требует проверки на целевом сервере.

## Проверки

Из `backend/ai_call_service`:

```bash
python3.12 -m venv .venv
. .venv/bin/activate
pip install -r requirements-dev.txt
ruff check src tests
ruff format --check src tests
mypy src
pytest
```

Для всех PostgreSQL-тестов экспортируйте `AI_TEST_DATABASE_URL` на **выделенную пустую БД с суффиксом `_test`**. Тесты удаляют строки только в ней. Alembic применяется дважды, затем `alembic check` сверяет модель со схемой. Без этой переменной PostgreSQL-тесты явно пропускаются, что не считается интеграционной приёмкой.

```bash
export AI_TEST_DATABASE_URL='postgresql+asyncpg://postgres:ci-only@127.0.0.1:55432/ai_call_test'
pytest tests/integration tests/unit
```

Для реальной модели на Ubuntu (без подмены HTTP):

```bash
AI_LIVE_OLLAMA_URL=http://127.0.0.1:11434 LLM_MODEL=qwen3.5:4b \
  pytest tests/integration/test_live_ollama.py -v
```

HTTP-контракт и адаптеры SSO/Ollama также проверяются контролируемыми транспортами **только внутри тестов**. Реальная SSO-сессия проверяется существующим контрактом `/users/me`; приёмка с серверной моделью и согласованной синхронизацией остаётся отдельной стадией. Для прямого запуска экспортируйте `AI_DATABASE_URL`, `AI_SSO_URL`, `LLM_BASE_URL` с локальными адресами, выполните `PYTHONPATH=src alembic upgrade head`, затем `PYTHONPATH=src uvicorn ai_call_service.http.app:create_app --factory --port 8004 --no-access-log`.

Переход с собственных проекций на внутренний API AI Context описан в [общем плане бэкенда](../../../docs/backend-plan.md).

Внутренний маршрут Telegram использует тот же обработчик вопросов и модель Ollama. Актуальный учебный контекст он получает через `AI_PLANNER_URL` (по умолчанию `http://planner:8080`). [Контракт](api-schema.md#вопросы-из-telegram)

Для AI-002 используется `infra/compose/compose.ai-context.yaml` после основного, AI и академического Compose. [Команды обновления и отката](../../../infra/runbooks/ai/ai-context-rollout.md).

Для административного обзора Gateway учитывает исходы публичных вопросов и наличие источников в успешном ответе. [Метрики](metrics.md)
