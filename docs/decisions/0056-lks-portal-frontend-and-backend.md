# 0039. Интерфейс личного кабинета в `frontend/lks/` и временный фасад `portal_service`

Принято 2026-12-10.

**Контекст.** В репозитории утверждены дизайн-система **«поток.» (Liquid Glass)** ([`DESIGN.md`](../../DESIGN.md)), автономный макет ([`frontend/index.html`](../../frontend/index.html)) и карта 13 целевых микросервисов ([`docs/backend-plan.md`](../backend-plan.md)), при этом прикладные сервисы `academic_directory`, `scheduling`, `planner`, `messenger`, `news` и `ai_call_service` находятся на стадии каркасов. Требуется перенести портал на рабочий стек Next.js 16 + Tailwind CSS 4 и обеспечить работающий локальный HTTP API по согласованным контрактам `/api/v1/*` без ожидания полной реализации каждого отдельного микросервиса.

**Решение.**
1. Реализовать рабочее веб-приложение личного кабинета **«поток.» (`potok.`)** в [`frontend/lks/`](../../frontend/lks/) на базе Next.js 16 App Router, React 19, строгого TypeScript, Tailwind CSS 4, `framer-motion` и `zod`, сохранив [`frontend/index.html`](../../frontend/index.html) как автономный однофайловый макет.
2. Поддержать два режима работы интерфейса: живой режим через API Gateway (`/api/v1/*` с проверкой ответов на границе) и явно маркированный бейджем `Демо` / `Demo` автономный режим с локальным сохранением в браузере, чтобы портал оставался полностью проверяемым при остановленном бэкенде.
3. Реализовать модульный сервис [`backend/portal_service/`](../../backend/portal_service/docs/README.md) на Python (FastAPI + SQLite + выгрузка `schedule tables/bmstu-schedule.json`) как локальный фасад согласованных контрактов `/api/v1/*` с проверкой сессии через SSO (`/api/v1/users/me`), `Idempotency-Key`, оптимистическими ревизиями (`revision`), защитой от пересечений броней и локализованными ошибками RU/EN, маршрутизируемый через `backend/api_gateway`. Существующие каркасы целевых сервисов сохраняются без изменений.

**Последствия.** По мере готовности отдельных сервисов (`academic_directory`, `scheduling`, `planner`, `messenger`, `news`, `ai_call_service`) маршруты YARP в [`backend/api_gateway/src/appsettings.json`](../../backend/api_gateway/src/appsettings.json) переводятся на целевые кластеры без изменения контрактов `frontend/lks/`. См. также [дизайн-решение атласа](../../frontend/lks/docs/atlas-decision.md), [общий API](../api-schema.md) и [решение по интерфейсу звонков](../live-lectures/0017-calling-frontend.md).
