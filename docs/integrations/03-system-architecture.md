# 03. Системная архитектура Integration Platform

---

## 1. Выбор архитектурной топологии

### 1.1 Сравнение вариантов

| Критерий | A. Модульный монолит внутри существующего сервиса (напр. `sso` или будущего `schedule`) | B. Выделенный сервис `backend/integrations` (Modular Monolith внутри, два режима `--mode=all|api|worker`) — **ВЫБРАНО** | C. Набор отдельных микросервисов (OAuth-сервис, Sync-сервис, Google-адаптер, Apple-адаптер) |
| --- | --- | --- | --- |
| **Соответствие `dobrobmstu`** | Нарушает границы `sso` (который отвечает строго за идентичность) и смешивает внешний I/O с критическим офлайн-расписанием. | Полностью соответствует [0001/0009](../decisions/0009-service-directories.md) (`backend/<service_name>`), [0002](../decisions/0002-database-ownership.md) (`Database per service`) и YARP-шлюзу ([0011](../decisions/0011-api-gateway.md)). | Преждевременное усложнение: дублирование конфигурации, распределённые транзакции между секретами и sync-состоянием, рост latency и Compose-стека. |
| **Изоляция секретов и отказных доменов** | Секреты OAuth/CalDAV оказываются в одной БД с учётными записями или расписанием. | Отдельная внутренняя БД `integrations-db` (PostgreSQL 17) в изолированной сети Compose; падение или торможение внешнего API не затрагивает `sso` и расписание. | Максимальная изоляция, но требует mTLS/внутренней авторизации между 4+ сервисами. |
| **Масштабирование API и фоновых воркеров** | Нельзя масштабировать polling отдельно от HTTP. | Один образ и единая кодовая база: в MVP запускается `--mode=all`; в Production масштабируется отдельно как `integrations-api` и пул `integrations-worker`. | Независимое масштабирование, но кратный рост операционных расходов. |
| **Стек и скорость разработки** | Ограничено циклом релизов родительского сервиса. | C# / .NET 10 (единый стек с `api_gateway`, `sso`, `notifications`), EF Core 10, `Confluent.Kafka`, прямой in-process вызов адаптеров без лишнего RPC. | Высокие накладные расходы на межсервисные контракты. |

### 1.2 Обоснование выбранного решения

1. **Выделенный сервис `backend/integrations` на C# / .NET 10** обеспечивает изоляцию:
   - Собственная БД PostgreSQL 17 (`integrations-db`) защищает зашифрованные внешние токены и App-Specific Passwords от компрометации других сервисов.
   - Интеграционный I/O (парсинг XML/CalDAV, TLS-вызовы Google/Apple, retry-циклы) полностью вынесен из контура обязательного офлайн-расписания и `sso`.
2. **Внутренний Modular Monolith (Clean / Vertical-Layer Architecture)** исключает сетевые скачки между `ConnectionManager`, `CredentialManager`, `SynchronizationEngine` и `ProviderAdapters`, позволяя атомарно обновлять `IntegrationSyncStates`, `ExternalEntityMappings` и `IntegrationOutboxMessages` в одной транзакции PostgreSQL.
3. **Режимы запуска `all` / `api` / `worker`** дают простоту локального запуска через `docker compose` на старте и плавный переход к горизонтальному масштабированию воркеров без рефакторинга.

---

## 2. Системные диаграммы

### 2.1 Контейнерная схема в экосистеме Burmalstu

```mermaid
flowchart LR
    User["Студент / Преподаватель"] -->|"HTTPS / UI Liquid Glass"| FE["Frontend (Next.js)"]
    GoogleCloud["Google Calendar API v3 + OAuth2"]
    AppleICloud["Apple iCloud CalDAV (caldav.icloud.com)"]

    FE -->|"/api/v1/integrations/*"| GW["API Gateway (ASP.NET Core 10 + YARP)"]
    GoogleCloud -->|"Webhook POST /webhooks/google"| GW
    GW -->|"Bearer / __Host-sso"| SSO["backend/sso (PostgreSQL 17)"]
    GW -->|"Проксирование маршрутов"| INT_API["backend/integrations (--mode=api)"]

    INT_API -->|"GET /api/v1/users/me"| SSO
    INT_API <-->|"EF Core 10 (Npgsql)"| INT_DB[("integrations-db (PostgreSQL 17)")]
    INT_WRK["backend/integrations (--mode=worker)"] <-->|"SKIP LOCKED / Leases"| INT_DB
    INT_WRK -->|"REST/JSON + OAuth2"| GoogleCloud
    INT_WRK -->|"CalDAV XML + ICS"| AppleICloud
    INT_WRK <-->|"ICalendarDomainPort (HTTP / Kafka)"| SCHED["Сервис расписания и планировщика (target)"]
    INT_WRK -->|"Outbox -> integrations.events.v1"| KAFKA["Apache Kafka (KRaft)"]
    KAFKA -->|"Уведомления об ошибках и конфликтах"| NOTIF["backend/notifications"]
```

### 2.2 Взаимодействие внутренних подсистем `backend/integrations`

```mermaid
flowchart TD
    API["Integration API + Webhook Router"] --> OBS["Observability Layer"]
    API --> AUTH["Authentication Manager"]
    API --> CONN["Connection Manager"]
    API --> SCHED_JOB["Job Scheduler"]

    AUTH --> CRED["Credential Manager"]
    AUTH --> REG["Provider Registry & Capability Registry"]
    CONN --> REG
    CONN --> CRED
    CONN --> BUS["Integration Event Bus (Outbox -> Kafka)"]

    WRK["Background Workers"] --> SCHED_JOB
    WRK --> SYNC["Synchronization Engine"]
    WRK --> WH_RENEW["Webhook Renewal Coordinator"]

    SYNC --> CRED
    SYNC --> REG
    SYNC --> MAP["Data Mapping Layer"]
    SYNC --> CONF["Conflict Resolution Engine"]
    SYNC --> BUS
    SYNC --> DOMAIN["ICalendarDomainPort"]

    REG --> ADAPTERS["Provider Adapters (Google / Apple / Future)"]
    ADAPTERS --> CORE["Integration Core (Domain & Errors)"]
```

---

## 3. Спецификация 16 компонентов платформы

Ниже описаны все компоненты платформы, их контракты, зависимости, жизненный цикл и точное размещение в `backend/integrations/src/` (с учётом правила [code-style.md](../code-style.md): один рукописный тип — один одноимённый файл).

### 3.1 Integration Core
- **Назначение:** Независимое доменное ядро: базовые сущности, value objects, перечисления состояний, каноническая модель `UnifiedCalendarEvent` и иерархия ошибок `IntegrationError`.
- **Ответственность:** Валидация инвариантов домена (границы синхронизации, переходы статусов подключения, правила дат/таймзон), без зависимостей от БД, HTTP и конкретных провайдеров.
- **Публичные контракты:** `IntegrationConnection`, `ExternalResource`, `UnifiedCalendarEvent`, `EventTimeSpec`, `RecurrenceSpec`, `IntegrationError`, `IntegrationErrorCategory`, `ConnectionStatus`, `SyncDirection`, `ConflictPolicy`.
- **Зависимости:** Отсутствуют (только BCL .NET 10).
- **Взаимодействие:** Используется всеми слоями Application, Infrastructure и Http.
- **Жизненный цикл:** Чистые объекты домена в памяти / EF-сущности, маппящиеся конфигурациями инфраструктуры.
- **Обработка ошибок:** Выброс/возврат строго типизированных доменных ошибок с машинным кодом (`DomainRuleViolation`).
- **Масштабирование:** Stateless.
- **Расположение:** `backend/integrations/src/Domain/Core/` и `backend/integrations/src/Domain/Calendar/`.

### 3.2 Provider Registry
- **Назначение:** Единый каталог зарегистрированных провайдеров (`google_calendar`, `apple_icloud`, в будущем `ms_outlook`, `generic_caldav`, `todoist`, `slack` и др.).
- **Ответственность:** Регистрация реализаций `IIntegrationProvider` при старте через DI, поиск адаптера по `providerKey`, фильтрация доступных провайдеров по категории и feature flags.
- **Публичные контракты:** `IProviderRegistry` (`GetRequired(string providerKey)`, `TryGet(string providerKey)`, `ListAll(ProviderCategory? category)`).
- **Зависимости:** Набор `IEnumerable<IIntegrationProvider>`, `IOptions<FeatureFlagsOptions>`.
- **Взаимодействие:** Вызывается `Integration API`, `AuthenticationManager`, `ConnectionManager`, `SynchronizationEngine`, `WebhookRouter`.
- **Жизненный цикл:** Singleton (все адаптеры stateless и потокобезопасны).
- **Обработка ошибок:** При запросе неизвестного или отключённого `providerKey` возвращает `ProviderNotSupportedException` (HTTP `404` / `400`).
- **Масштабирование:** In-memory `FrozenDictionary` на экземпляр.
- **Расположение:** `backend/integrations/src/Application/Abstractions/IProviderRegistry.cs` и `ProviderRegistry.cs`.

### 3.3 Capability Registry
- **Назначение:** Централизованное разрешение поддерживаемых возможностей и доменных интерфейсов каждого провайдера.
- **Ответственность:** Ответы на запросы вида «поддерживает ли провайдер webhooks?», «какие режимы синхронизации допустимы?», «доступен ли `ICalendarWriteProvider`?».
- **Публичные контракты:** `ICapabilityRegistry` (`GetDescriptor(string providerKey)`, `Supports(string providerKey, ProviderCapability capability)`, `TryGetCapability<TCapability>(string providerKey, out TCapability? adapter)`).
- **Зависимости:** `IProviderRegistry`.
- **Взаимодействие:** Используется `SynchronizationEngine` (выбор webhook vs polling), `CalendarDataMapper` (фильтрация участников), `Integration API` (формирование каталога для фронтенда).
- **Жизненный цикл:** Singleton.
- **Обработка ошибок:** Явный `CapabilityNotSupportedException`, если сценарий ошибочно вызывает неподдерживаемую операцию.
- **Масштабирование:** Stateless O(1).
- **Расположение:** `backend/integrations/src/Application/Abstractions/ICapabilityRegistry.cs`.

### 3.4 Connection Manager
- **Назначение:** Управление жизненным циклом подключённых аккаунтов (`IntegrationConnection`), списком внешних ресурсов (`ExternalResources`) и настройками синхронизации (`IntegrationSyncConfigs`).
- **Ответственность:** Создание/переактивация подключений, проверка квот на пользователя, пауза/возобновление, отключение аккаунта с каскадной очисткой секретов, отзывом токенов, остановкой webhooks и отменой задач; обнаружение и сохранение календарей.
- **Публичные контракты:** `IConnectionManager` (`ListConnectionsAsync`, `GetConnectionAsync`, `DiscoverResourcesAsync`, `UpsertSyncConfigAsync`, `PauseAsync`, `ResumeAsync`, `DisconnectAsync`, `PurgeDataAsync`).
- **Зависимости:** `IProviderRegistry`, `ICredentialManager`, `IJobScheduler`, `IIntegrationEventBus`, `ITransaction`, репозитории БД.
- **Взаимодействие:** При `DisconnectAsync` атомарно переводит статус в `disconnecting`, отменяет активные задачи в `IntegrationSyncJobs`, ставит задачу отзыва токена/удаления webhook и очищает `IntegrationCredentials`.
- **Жизненный цикл:** Scoped (на HTTP-запрос / единицу работы).
- **Обработка ошибок:** Изоляция по `OwnerAccountId`; оптимистичная блокировка по `RowVersion`/`Version` (HTTP `409 concurrent_update`).
- **Масштабирование:** Stateless при опоре на PostgreSQL.
- **Расположение:** `backend/integrations/src/Application/Connections/ConnectionManager.cs`.

### 3.5 Authentication Manager
- **Назначение:** Проведение сценариев первичной аутентификации и повторной авторизации для OAuth 2.0 + PKCE и credential-based провайдеров (Apple App-Specific Password).
- **Ответственность:** Генерация `state` и `code_verifier`, сохранение одноразовой записи `IntegrationOAuthStates` с привязкой к браузерной cookie, обработка callback, валидация App-Specific Password через CalDAV discovery, координация привязки/переподключения существующего `IntegrationConnection`.
- **Публичные контракты:** `IAuthenticationManager` (`BeginOAuthAsync`, `CompleteOAuthAsync`, `ConnectWithCredentialsAsync`, `BeginReconnectAsync`).
- **Зависимости:** `ICapabilityRegistry`, `ICredentialManager`, `IConnectionManager`, `ICredentialProtector`, `TimeProvider`.
- **Взаимодействие:** Вызывается `OAuthCallbackEndpoints` и `Endpoints`; после подтверждения доступа делегирует сохранение секретов в `CredentialManager` и постановку первичной задачи discovery/sync в `JobScheduler`.
- **Жизненный цикл:** Scoped.
- **Обработка ошибок:** Защита от replay/CSRF (`invalid_oauth_state`), отмена пользователем (`oauth_access_denied`), неверный пароль приложения (`invalid_provider_credentials` с безопасной подсказкой).
- **Масштабирование:** Состояние OAuth-потока хранится в PostgreSQL (`IntegrationOAuthStates`), что позволяет принимать callback на любом инстансе API за балансировщиком.
- **Расположение:** `backend/integrations/src/Application/Connections/AuthenticationManager.cs`.

### 3.6 Credential Manager
- **Назначение:** Безопасное хранение, выдача, обновление (refresh) и уничтожение учётных данных провайдеров.
- **Ответственность:** Envelope encryption (AES-256-GCM) через `ICredentialProtector`, распределённая блокировка обновления OAuth-токенов (`RefreshLeaseOwner` / `RefreshLeaseUntil`), ротация DEK/KEK, немедленный отзыв и затирание при отключении.
- **Публичные контракты:** `ICredentialManager` (`StoreCredentialsAsync`, `GetValidCredentialsAsync`, `ForceRefreshAsync`, `RevokeAndDeleteAsync`, `RotateMasterKeyBatchAsync`).
- **Зависимости:** `ICredentialProtector`, `IMasterKeyProvider`, `ICapabilityRegistry`, `IntegrationsDbContext`, `TimeProvider`.
- **Взаимодействие:** Воркеры и сервисы никогда не читают таблицу `IntegrationCredentials` напрямую — только через `GetValidCredentialsAsync`. Если до истечения access token осталось < 120 сек, менеджер захватывает lease в БД, обновляет токен у провайдера и возвращает свежий токен всем ожидающим потокам.
- **Жизненный цикл:** Scoped.
- **Обработка ошибок:** При `invalid_grant` (отзыв токена пользователем в Google или отзыв пароля приложения в Apple) переводит подключение в статус `reauthorization_required`, прекращает повторы и публикует событие уведомления.
- **Масштабирование:** Конкурентность между множеством воркеров защищена распределённым lease в PostgreSQL.
- **Расположение:** `backend/integrations/src/Application/Connections/CredentialManager.cs` и `Infrastructure/Security/AesGcmCredentialProtector.cs`.

### 3.7 Provider Adapters
- **Назначение:** Инкапсуляция протоколов конкретных внешних API (REST/JSON Google, XML/WebDAV/ICS Apple iCloud, в будущем Graph, Todoist и т.д.).
- **Ответственность:** Реализация одного или нескольких capability-интерфейсов, маппинг внешнего формата в `UnifiedCalendarEvent` и обратно с сохранением неизвестных полей, трансляция ошибок провайдера в `IntegrationProviderException`.
- **Публичные контракты:** `GoogleCalendarProvider`, `AppleCalDavProvider` (реализуют интерфейсы из `Application/Abstractions/`).
- **Зависимости:** Типизированные `HttpClient` с `SsrfSafeHttpHandlerFactory`, `SafeXmlParser`, `TimeProvider`. Никаких зависимостей на `DbContext` или другие адаптеры.
- **Взаимодействие:** Вызываются строго через `ICapabilityRegistry` / `IProviderRegistry`.
- **Жизненный цикл:** Transient/Singleton stateless адаптеры поверх `IHttpClientFactory`.
- **Обработка ошибок:** Маппинг HTTP-статусов (`401`, `403 rateLimitExceeded`, `410 Gone`, `412 Precondition Failed`, `429`, `5xx`) в `IntegrationErrorCategory`.
- **Масштабирование:** Ограничиваются внешним rate-limiter'ом и пер-пользовательскими квотами.
- **Расположение:** `backend/integrations/src/Infrastructure/Providers/<ProviderName>/`.

### 3.8 Synchronization Engine
- **Назначение:** Оркестрация всех видов синхронизации (Initial, Incremental, Scheduled, Manual, Webhook, Full Resync, Recovery, Outbound Push).
- **Ответственность:** Захват эксклюзивной аренды на `IntegrationSyncStates`, пагинация с сохранением checkpoint, вычисление diff по маппингам, предотвращение sync loops, вызов `ConflictResolutionEngine`, применение изменений во внутренний домен (`ICalendarDomainPort`) или внешний провайдер, обработка tombstones.
- **Публичные контракты:** `ISynchronizationEngine` (`ExecuteJobAsync(SyncJobContext job, CancellationToken ct)`).
- **Зависимости:** `ICapabilityRegistry`, `ICredentialManager`, `ICalendarDataMapper`, `IConflictResolutionEngine`, `SyncLoopGuard`, `ICalendarDomainPort`, `IIntegrationEventBus`, `ITransaction`.
- **Взаимодействие:** Вызывается воркерами при обработке `IntegrationSyncJobs`.
- **Жизненный цикл:** Scoped на выполнение одной задачи; длительные операции периодически продлевают `ActiveLeaseUntil`.
- **Обработка ошибок:** При частичном сбое на странице сохраняет прогресс обработанных элементов, при `SyncTokenExpired` (`410`) автоматически переходит к `RecoverySync`.
- **Масштабирование:** Горизонтальное масштабирование по количеству `SyncConfigId` (1 активный воркер на 1 календарь одновременно).
- **Расположение:** `backend/integrations/src/Application/Sync/SynchronizationEngine.cs`.

### 3.9 Data Mapping Layer
- **Назначение:** Двустороннее преобразование доменной модели портала (`ICalendarDomainPort` DTO) ↔ `UnifiedCalendarEvent` ↔ `ExternalEntityMappings` snapshots, а также вычисление канонических SHA-256 хэшей.
- **Ответственность:** Нормализация часовых поясов IANA, DST, all-day дат, `RRULE`/исключений, безопасная санитизация HTML-описаний, сохранение неподдерживаемых полей (`PreservedProviderRawData`), подавление отправки писем гостям.
- **Публичные контракты:** `ICalendarDataMapper` (`ToCanonicalHash`, `ComputeFieldDiff`, `MapInternalToUnified`, `ApplyUnifiedToInternal`).
- **Зависимости:** `Integration Core`, `Ical.Net` / канонический RFC 5545 сериализатор.
- **Взаимодействие:** Вызывается внутри `SynchronizationEngine` и `ConflictResolutionEngine`.
- **Жизненный цикл:** Singleton / stateless.
- **Обработка ошибок:** При некорректной дате или битой `RRULE` конкретного внешнего события фиксирует предупреждение на уровне события, не обрушивая синхронизацию всего календаря.
- **Масштабирование:** CPU-bound, легко масштабируется вместе с воркерами.
- **Расположение:** `backend/integrations/src/Application/Sync/CalendarDataMapper.cs`.

### 3.10 Conflict Resolution Engine
- **Назначение:** Детекция и разрешение одновременных изменений одной и той же сущности во внутренней и внешней системах.
- **Ответственность:** Трёхстороннее сравнение (`BaseSnapshot` из `ExternalEntityMappings` vs `InternalState` vs `ExternalState`), выполнение выбранной политики (`external_wins_with_backup`, `internal_wins`, `field_merge`, `manual`), запись неразрешённых или бэкапированных конфликтов в `IntegrationConflicts`, применение ручного выбора пользователя.
- **Публичные контракты:** `IConflictResolutionEngine` (`EvaluateAndResolveAsync`, `ResolveManuallyAsync`).
- **Зависимости:** `ICalendarDataMapper`, репозитории `IntegrationConflicts` и `ExternalEntityMappings`, `IIntegrationEventBus`.
- **Взаимодействие:** Вызывается `SynchronizationEngine` при несовпадении хэшей обеих сторон относительно базового снимка и `Integration API` при ручном разрешении.
- **Жизненный цикл:** Scoped.
- **Обработка ошибок:** При изменении конфликта между обнаружением и ручным решением срабатывает `concurrent_update` (`409`).
- **Масштабирование:** Stateless.
- **Расположение:** `backend/integrations/src/Application/Sync/ConflictResolutionEngine.cs`.

### 3.11 Webhook Router
- **Назначение:** Единая точка приёма, аутентификации и маршрутизации входящих webhook-уведомлений от внешних провайдеров.
- **Ответственность:** Быстрая проверка подписи/токена канала (`X-Goog-Channel-Token`), защита от replay-атак (`LastMessageNumber`), трансляция handshake-событий (`X-Goog-Resource-State: sync`), постановка дедуплицированной задачи `webhook_sync` в `JobScheduler`.
- **Публичные контракты:** `IWebhookRouter` (`RouteAsync(string providerKey, WebhookHttpRequest request, CancellationToken ct)`).
- **Зависимости:** `ICapabilityRegistry`, `IJobScheduler`, репозиторий `IntegrationWebhookSubscriptions`.
- **Взаимодействие:** Вызывается анонимными (подписанными провайдером) endpoint'ами `WebhookEndpoints`; никогда не выполняет саму синхронизацию в HTTP-потоке!
- **Жизненный цикл:** Scoped; целевой SLA ответа `≤ 200 мс`.
- **Обработка ошибок:** Неизвестный или остановленный `channelId` возвращает `202`/`410` (сигнал провайдеру прекратить слать push); неверная подпись — `401` + запись в `IntegrationAuditLogs` с маскированием тела.
- **Масштабирование:** Масштабируется в пуле `--mode=api`.
- **Расположение:** `backend/integrations/src/Application/Webhooks/WebhookRouter.cs` и `Http/WebhookEndpoints.cs`.

### 3.12 Job Scheduler
- **Назначение:** Постановка, дедупликация, приоритизация и планирование фоновых задач интеграций.
- **Ответственность:** Создание записей `IntegrationSyncJobs` с проверкой уникального индекса `DeduplicationKey`, расчёт `NextRunAt` (включая exponential backoff + jitter), планирование периодических задач (для Apple polling и резервного polling Google) и обновления webhook-каналов.
- **Публичные контракты:** `IJobScheduler` (`EnqueueAsync`, `CancelByConnectionAsync`, `ScheduleRetryAsync`, `MoveToDeadLetterAsync`, `ReplayDeadLetterAsync`).
- **Зависимости:** `IntegrationsDbContext`, `TimeProvider`.
- **Взаимодействие:** Вызывается API, `WebhookRouter`, `PeriodicSyncSchedulerWorker`, `WebhookRenewalCoordinator`.
- **Жизненный цикл:** Scoped.
- **Обработка ошибок:** Конфликт уникального индекса `DeduplicationKey` считается штатной дедупликацией (возвращает ID уже поставленной активной задачи).
- **Масштабирование:** Опирается на индекс PostgreSQL `FOR UPDATE SKIP LOCKED`.
- **Расположение:** `backend/integrations/src/Application/Jobs/JobScheduler.cs`.

### 3.13 Background Workers
- **Назначение:** Исполнители асинхронной работы в фоне (`IHostedService` / `BackgroundService`).
- **Ответственность:**
  1. `SyncJobWorkerPool`: выборка задач через `SKIP LOCKED`, поддержка heartbeat-аренды, лимитирование параллелизма и rate limits, выполнение через `SynchronizationEngine`.
  2. `PeriodicSyncSchedulerWorker`: периодический обход `IntegrationSyncStates` по `NextScheduledSyncAt` (polling для Apple iCloud + резервная проверка для Google на случай пропущенных webhooks).
  3. `WebhookRenewalWorker`: поиск `IntegrationWebhookSubscriptions` с `RenewAfterAt <= now` и перерегистрация каналов минимум за 24 ч до истечения.
  4. `OutboxPublisherWorker`: публикация невыгруженных сообщений из `IntegrationOutboxMessages` в Kafka.
  5. `KafkaDomainEventConsumer`: чтение внутренних событий изменения личного календаря/расписания для мгновенного `outbound_push`.
- **Публичные контракты:** Стандартный `Microsoft.Extensions.Hosting.BackgroundService`.
- **Зависимости:** `IServiceScopeFactory` (создаёт отдельный DI-scope на каждую задачу), `IJobScheduler`, `ISynchronizationEngine`.
- **Взаимодействие:** Работают в `--mode=all` или выделенном `--mode=worker`.
- **Жизненный цикл:** Graceful shutdown с ожиданием завершения текущего батча и освобождением leases при остановке токена.
- **Обработка ошибок:** Перехват исключений на уровне одной задачи (изоляция воркера), классификация повторов vs DLQ.
- **Масштабирование:** Реплицируются горизонтально; конкуренция устраняется `SKIP LOCKED` и per-connection rate limiters.
- **Расположение:** `backend/integrations/src/Infrastructure/Workers/` и `Infrastructure/Kafka/`.

### 3.14 Integration Event Bus
- **Назначение:** Надёжная публикация доменных событий платформы интеграций по паттерну **Transactional Outbox** через существующий брокер Apache Kafka.
- **Ответственность:** Запись событий (`integration.connection.degraded`, `integration.reauth_required`, `integration.sync.completed`, `integration.conflict.detected`) в `IntegrationOutboxMessages` в одной транзакции с изменением состояния в БД и асинхронная доставка в топик `integrations.events.v1`.
- **Публичные контракты:** `IIntegrationEventBus` (`PublishInTransactionAsync(IntegrationDomainEvent evt, CancellationToken ct)`).
- **Зависимости:** `IntegrationsDbContext`, `Confluent.Kafka` `IProducer<string, string>` (в `OutboxPublisherWorker`).
- **Взаимодействие:** Обеспечивает связь с `backend/notifications` (отправка уведомления пользователю, если токен истёк или найден конфликт) и аудитом.
- **Жизненный цикл:** Запись синхронно в транзакции бизнес-операции; доставка — асинхронно `At-Least-Once` с ключом партиционирования `OwnerAccountId`.
- **Обработка ошибок:** Повторы публикации в Kafka без потери событий при кратковременной недоступности брокера.
- **Масштабирование:** Партиционирование топика по `OwnerAccountId`.
- **Расположение:** `backend/integrations/src/Application/Jobs/IntegrationEventBus.cs` и `Infrastructure/Kafka/OutboxPublisherWorker.cs`.

### 3.15 Integration API
- **Назначение:** Внешний HTTP REST-интерфейс для фронтенда и шлюза (`api_gateway`).
- **Ответственность:** Приём запросов по `/api/v1/integrations/*`, аутентификация и авторизация через `SsoAuthenticationFilter` (`GET /api/v1/users/me`), проверка ownership и `Idempotency-Key`, валидация DTO, маппинг ошибок на `{code, message, requestId, fields?}` с локализацией `Accept-Language: ru|en`.
- **Публичные контракты:** 17 REST endpoint'ов ([11-api-specification.md](11-api-specification.md)), `/health/live`, `/health/ready`.
- **Зависимости:** `ConnectionManager`, `AuthenticationManager`, `JobScheduler`, `ConflictResolutionEngine`, `WebhookRouter`, `SsoSessionIntrospector`.
- **Взаимодействие:** Работает за YARP (`backend/api_gateway`).
- **Жизненный цикл:** Stateless ASP.NET Core 10 Minimal API (аналогично `backend/sso/src/Http/Endpoints.cs`).
- **Обработка ошибок:** Централизованный middleware `Errors`, `Cache-Control: no-store`, скрытие внутренних исключений.
- **Масштабирование:** Горизонтально в режиме `--mode=api` за YARP.
- **Расположение:** `backend/integrations/src/Http/`.

### 3.16 Observability Layer
- **Назначение:** Сквозная наблюдаемость, аудит и диагностика без утечки пользовательских секретов и персональных данных.
- **Ответственность:** Структурное JSON-логирование с обязательной редакцией секретов/ПДн, метрики OpenTelemetry (latency, error rate, queue depth, refresh failures, rate-limit hits), распределённый трейсинг W3C `traceparent`, health checks БД и Kafka, `IntegrationAuditLogs`.
- **Публичные контракты:** `IIntegrationMetrics`, `IAuditLogger`, `SecretRedactingLogProcessor`, `IntegrationsReadinessCheck`.
- **Зависимости:** OpenTelemetry SDK, `ILogger`, `IntegrationsDbContext`.
- **Взаимодействие:** Инструментирует HTTP-пайплайн, воркеры, провайдерные HTTP-клиенты и менеджер секретов.
- **Жизненный цикл:** Инициализируется в `ServiceRegistration.cs` при старте хоста.
- **Обработка ошибок:** Сбой экспорта телеметрии не должен останавливать бизнес-операции.
- **Масштабирование:** Pull-метрики `/metrics` (Prometheus) или OTLP push.
- **Расположение:** `backend/integrations/src/Infrastructure/Observability/` и `Configuration/ServiceRegistration.cs`.

---

## 4. Итоговая структура каталогов `backend/integrations` (целевая)

```text
backend/integrations/
├── Integrations.slnx
├── Dockerfile
├── .dockerignore
├── docs/
│   ├── README.md
│   ├── api-schema.md
│   └── database-schema.md
├── src/
│   ├── Integrations.csproj
│   ├── Program.cs
│   ├── Configuration/
│   ├── Domain/
│   │   ├── Core/
│   │   └── Calendar/
│   ├── Application/
│   │   ├── Abstractions/
│   │   ├── Connections/
│   │   ├── Sync/
│   │   ├── Webhooks/
│   │   └── Jobs/
│   ├── Infrastructure/
│   │   ├── Persistence/
│   │   ├── Security/
│   │   ├── Sso/
│   │   ├── Kafka/
│   │   ├── Workers/
│   │   ├── Observability/
│   │   └── Providers/
│   │       ├── GoogleCalendar/
│   │       │   └── GoogleCalendarProvider.api.md
│   │       └── AppleCalDav/
│   │           └── AppleCalDavProvider.api.md
│   └── Http/
└── tests/
    ├── unit/
    └── integration/
```
