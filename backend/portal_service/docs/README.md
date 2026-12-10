# Микросервис Portal Service (временный локальный фасад)

Реализует согласованные внешние контракты `/api/v1/*` для личного кабинета [`frontend/lks`](../../../frontend/lks/) на время разработки целевых сервисов [`academic_directory`](../../academic_directory/docs/README.md), [`scheduling`](../../scheduling/docs/README.md), [`planner`](../../planner/docs/README.md), [`messenger`](../../messenger/docs/README.md), [`news`](../../news/docs/README.md). [Общие данные веб- и мобильного кабинета](../../../docs/decisions/0073-shared-mobile-web-workspace.md)

## Код и среда

- Каталог: `backend/portal_service/src/portal_service`
- Язык и среда: Python 3.9+ (локально) / Python 3.12 (Docker / CI), FastAPI, Pydantic v2, Uvicorn, HTTPX, встроенный SQLite (WAL).
- Источник расписания задаёт `PORTAL_SCHEDULE_FILE`. Compose читает `/schedule/bmstu-schedule.json` из тома `telegram-schedule`. Каталог использует группы и занятия из выгрузки. При её отсутствии расписание пусто.
- Для проверки названий при регистрации без выгрузки используется [резервный список из 1 099 групп](../src/portal_service/infrastructure/data/bmstu-group-names.txt). Это названия из среза открытого расписания за 9 декабря 2026 года, зафиксированного в истории проекта. [Контракт проверки](api-schema.md#проверка-названия-группы)

## Локальная работа

```bash
python3 -m venv backend/portal_service/.venv
backend/portal_service/.venv/bin/pip install -r backend/portal_service/requirements-dev.txt
PYTHONPATH=backend/portal_service/src backend/portal_service/.venv/bin/uvicorn portal_service.http.app:create_app --factory --host 127.0.0.1 --port 8004
curl -f http://127.0.0.1:8004/health/ready
```

Переменные окружения без секретов перечислены в корневом `.env.example` (`PORTAL_SSO_ORIGIN`, `PORTAL_DB_PATH`, `PORTAL_SCHEDULE_FILE`, `PORTAL_TIMEZONE`, `PORTAL_BIND_HOST`, `PORTAL_PORT`).

## Проверки

```bash
cd backend/portal_service
ruff check src tests
ruff format --check src tests
mypy src
pytest
```

## Источники данных

В файл выгрузки можно включить массивы `rooms`, `news`, `teams` и объект `retakeSlots`, ключи которого совпадают с идентификаторами групп. Поля каждой записи совпадают с именами полей [RoomInfo, NewsItem, TeamProfile и RetakeSlot](../src/portal_service/domain/models.py). Занятость комнаты вычисляется по занятиям из выгрузки и подтверждённым заявкам. Преподаватели и их дисциплины определяются по полям `teachers` и `title` занятий. Если источник оставлен пустым, соответствующий список возвращается пустым. В полном профиле Compose справочником и расписанием владеют Academic Directory и Scheduling, публикациями владеет News.

Время по умолчанию берётся из системных часов. Запросы помощника шлюз направляет в [AI Call Service](../../ai_call_service/docs/README.md).

## Эксплуатация

- Каждый ответ содержит заголовок `X-Request-Id` и `Cache-Control: no-store`.
- Ошибки возвращают `{code, message, requestId[, fields]}` на языке из `Accept-Language` (`ru` по умолчанию, `en` при `Accept-Language: en`).

[API сервиса](api-schema.md) · [Схема базы](database-schema.md)
