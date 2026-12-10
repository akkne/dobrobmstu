# 16. План реализации (Implementation Roadmap)

---

## 1. Декомпозиция на 10 этапов

```mermaid
flowchart LR
    P1["1. Foundation & Контракты"] --> P2["2. БД и Connections"]
    P2 --> P3["3. Auth & Credentials"]
    P2 --> P4["4. Sync Engine"]
    P3 --> P5["5. Google Provider"]
    P4 --> P5
    P3 --> P6["6. Apple CalDAV Provider"]
    P4 --> P6
    P5 --> P7["7. Frontend & UX"]
    P6 --> P7
    P5 --> P8["8. Reliability, Security, OTel"]
    P6 --> P8
    P7 --> P9["9. Testing & Prod Readiness"]
    P8 --> P9
    P9 --> P10["10. Future Providers (Outlook/Tasks/Chat)"]
```

| Этап | Ключевые задачи | Зависимости | Риски и спайки | Результаты и Acceptance Criteria |
| --- | --- | --- | --- | --- |
| **1. Foundation и общие контракты** | Инициализация `backend/integrations` по [правилам микросервисов](../microservices/README.md), структура слоёв, `IIntegrationProvider`, `ProviderRegistry`, `CapabilityRegistry`, календарные контракты, `UnifiedCalendarEvent`, `IntegrationError`, `ICalendarDomainPort` stub/client. | Решение `OQ-01` (целевой контракт внутреннего календаря) | Несоответствие модели событий будущего сервиса расписания | Солюшн `Integrations.slnx` собирается, `dotnet format` и unit-тесты домена зелёные. |
| **2. БД и Connection Management** | `IntegrationsDbContext`, 12 сущностей, миграция `0001_InitialIntegrationsSchema`, репозитории, `ConnectionManager`, `JobScheduler` (`SKIP LOCKED` + дедупликация), интеграция с SSO `GET /api/v1/users/me`. | Этап 1 | Гонки статусов при параллельном `pause`/`disconnect` | Двойной прогон миграций на PostgreSQL 17 успешен; интеграционные тесты изоляции `OwnerAccountId` зелёные. |
| **3. Auth и Credential Management** | `AesGcmCredentialProtector`, `EnvMasterKeyProvider`, команда `rotate-keys`, `CredentialManager` с распределённым refresh lease, `AuthenticationManager` (OAuth state + PKCE + cookie binding), `SsrfSafeHttpHandlerFactory`. | Этап 2 | Потеря рефреш-токена при гонке потоков | 10 параллельных потоков вызывают ровно 1 refresh; подмена AAD падает с криптографической ошибкой; SSRF/XXE-тесты пройдены. |
| **4. Synchronization Engine** | `SynchronizationEngine`, `CalendarDataMapper` (IANA/DST/all-day/RRULE/lossless raw), `SyncLoopGuard` (3 уровня), `ConflictResolutionEngine`, `IntegrationOutboxMessages` → Kafka, `SyncJobWorkerPool` + recovery sweep. | Этапы 1, 2 | Баги в каноническом хэше и DST-переходах | Проходят все unit- и DB-integration тесты синхронизации на мок-адаптере (T-01, T-05, T-07, T-08, T-09, T-10). |
| **5. Google Calendar Provider** | `GoogleCalendarProvider`, OAuth2 + PKCE, `calendarList.list`, `events.list` (`syncToken`, `410` recovery), `PATCH`/`POST`/`DELETE` (`sendUpdates=none`, `If-Match`), `events.watch` + `WebhookRouter` + `WebhookRenewalWorker`. | Этапы 3, 4 | **SPIKE-04** (`RRULE`/exceptions), **SPIKE-05** (OAuth verification) | Контрактные и sandbox E2E тесты на тестовом Google-аккаунте: двусторонняя синхронизация, 0 писем гостям, приём webhook и 410 recovery. |
| **6. Apple Calendar Provider** | `AppleCalDavProvider`, `SafeXmlParser`, 3-step discovery `caldav.icloud.com`, `getctag` + `sync-collection` + `calendar-multiget`, `PUT`/`DELETE` с `If-Match`, упаковка `<uid>.ics` + маппер `RECURRENCE-ID`, `PeriodicSyncSchedulerWorker`. | Этапы 3, 4 | **SPIKE-01** (`ETag` при `PUT`), **SPIKE-02** (подавление `ATTENDEE`), **SPIKE-03** (throttling) | Контрактные тесты (Radicale + фикстуры) и тест на реальном iCloud с App-Specific Password; при `401` статус `reauthorization_required`. |
| **7. Frontend и пользовательские настройки** | YARP-маршрут в `api_gateway`, 17 API endpoint'ов с `Idempotency-Key`, раздел `Settings -> Integrations` в дизайн-системе Burmalstu (RU/EN, Light/Dark), 9 состояний, 4-шаговый онбординг Apple, UI конфликтов. | Этапы 5, 6 | UX-трение при генерации App-Specific Password | Все сценарии в Playwright (RU и EN, Light и Dark) + проверка доступности клавиатурой зелёные. |
| **8. Reliability, Security и Observability** | OpenTelemetry метрики и трейсы, `SecretRedactingLogProcessor`, `/health/ready`, алерты, приватный ICS-экспорт портала (`PortalIcsFeedProvider`), ротация KEK, нагрузочное тестирование очереди и прогон security-тестов. | Этапы 5, 6, 7 | Попадание ПДн в логи, утечка памяти в XML/ICS-парсерах | Нагрузочный тест (1000 активных календарей), проверка логов на отсутствие секретов, зелёные runbooks. |
| **9. Testing и Production Readiness** | Сквозные тесты `tests/`, прохождение **Google OAuth App Verification** (выход из 7-дневного Testing), настройка публичного HTTPS webhook ingress, финальный security review и приёмка офлайн-режима портала. | Этап 8 | Задержки модерации Google Trust & Safety | Выполнение всех критериев в [20-acceptance-criteria.md](20-acceptance-criteria.md); портал работает при отключённом интернете. |
| **10. Дополнительные провайдеры (Post-MVP)** | Microsoft Outlook (Graph + 4230-min subscriptions), Generic CalDAV (Яндекс/Nextcloud), внешние ICS-ленты, не-календарные категории (`ITaskProvider`: Todoist/Jira/Notion; `IMessagingProvider`: Slack/Teams). | Этап 9 | Специфика throttling Graph и сторонних CalDAV | Новые адаптеры добавляются по [19-adding-new-providers.md](19-adding-new-providers.md) без правки ядра синхронизации. |

---

## 2. Сводка границ поставок

- **Релиз 1 (Calendar MVP — Этапы 1–7):** работающие Google Calendar и Apple iCloud Calendar, 3 режима синхронизации, безопасное разрешение конфликтов, настройки на русском и английском.
- **Релиз 2 (Production Readiness — Этапы 8–9):** верифицированный OAuth-экран Google, раздельные `--mode=api`/`--mode=worker`, мониторинг, приватная ICS-подписка, полный пакет безопасности и приёмочных тестов.
- **Релиз 3+ (Future — Этап 10):** Outlook, Generic CalDAV, Todoist, Notion, Slack, MS Teams, Jira.
