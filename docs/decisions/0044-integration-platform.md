# 0044. Платформа внешних интеграций и синхронизации календарей

Принято 2026-12-09.

**Контекст.** Порталу Burmalstu требуется единая расширяемая инфраструктура для подключения сторонних сервисов (на первом этапе — Google Calendar и Apple iCloud Calendar, в перспективе — Microsoft Outlook, CalDAV, ICS, Todoist, Notion, Slack, Teams, Jira) с сохранением обязательной автономной работы базового портала без интернета.

**Решение.** Спроектировать выделенный микросервис `backend/integrations` на C# / .NET 10 с собственной БД PostgreSQL 17 (`Database per service`), внутренним модульным монолитом и режимами запуска `--mode=all|api|worker`, работающий за YARP API Gateway по `/api/v1/integrations/*` и проверяющий сессии через `sso` (`GET /api/v1/users/me`). Использовать capability-based контракты провайдеров, прямые адаптеры (Google Calendar API v3 OAuth 2.0 + PKCE + webhooks и Apple iCloud CalDAV + App-Specific Password + polling), Envelope Encryption (AES-256-GCM), очереди задач PostgreSQL `SKIP LOCKED`, Kafka Outbox и 3-стороннее разрешение конфликтов с резервной копией. Полная архитектура, модель данных и план этапов зафиксированы в [документации платформы интеграций](../integrations/README.md) и [журнале ADR](../integrations/adr/README.md).

**Последствия.** На текущем этапе утверждена только техническая документация без изменения существующего кода, миграций и `infra/compose/compose.yaml`. Реализация пройдёт в 10 этапов (от базовых контрактов и БД до провайдеров, UI в стиле Liquid Glass на RU/EN и производственной готовности) с обязательным выполнением исследовательских спайков `SPIKE-01..05`.
