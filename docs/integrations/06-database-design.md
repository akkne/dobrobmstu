# 06. Модель данных и план миграций (`integrations-db`)

---

## 1. Принципы моделирования и адаптация под стандарты проекта

1. **Изоляция БД (Database per Service):** Согласно [решению 0002](../decisions/0002-database-ownership.md) и [стилю кода](../code-style.md), сервис `backend/integrations` владеет отдельной БД **PostgreSQL 17** (`integrations`), моделями EF Core 10 (провайдер Npgsql) и миграциями. Рукописный SQL в прикладном коде и тестах запрещён.
2. **Консолидация сущностей:** Из 12 концептуальных сущностей задания схема оптимизирована до **12 чётко разграниченных таблиц**:
   - `ExternalResource` и `ExternalCalendar` объединены в одну таблицу **`ExternalResources`** с дискриминатором `ResourceKind` (`calendar`, `task_list`, `channel`, `database`) и типизированным JSONB-контейнером `MetadataJson` (+ выделенные индексируемые колонки `TimeZone`, `AccessRole`, `IsPrimary`). Это предотвращает лишние join'ы и не требует менять схему при добавлении задач/мессенджеров.
   - `IntegrationOperation` разделена по чётким обязанностям на **`IntegrationSyncJobs`** (исполняемая очередь задач с дедупликацией), **`IntegrationOutboxMessages`** (Transactional Outbox в Kafka) и **`IntegrationAuditLogs`** (неизменяемая история действий и ошибок для пользователя и эксплуатации).
   - Добавлена таблица **`IntegrationOAuthStates`** для защиты OAuth 2.0 + PKCE в распределённой среде за балансировщиком.
3. **Запрет дублирования домена расписания:** Платформа **не копирует** университетское расписание вуза (`lessons`, `groups`, `rooms`) в собственные доменные таблицы. В `ExternalEntityMappings` хранятся только: внешние идентификаторы, `ETag`, `InternalRevision` и компактный `LastSyncedSnapshotJson` (для 3-way diff), а при подключении нескольких аккаунтов одного провайдера у каждого подключения свои изолированные `ExternalResources` и `ExternalEntityMappings`.

---

## 2. ER-диаграмма

```mermaid
erDiagram
    IntegrationConnections ||--o| IntegrationCredentials : "holds encrypted secrets"
    IntegrationConnections ||--o{ ExternalResources : "discovers"
    IntegrationConnections ||--o{ IntegrationSyncConfigs : "owns"
    IntegrationConnections ||--o{ IntegrationSyncJobs : "schedules"
    IntegrationConnections ||--o{ IntegrationWebhookSubscriptions : "registers"
    IntegrationConnections ||--o{ IntegrationAuditLogs : "records"

    ExternalResources ||--o| IntegrationSyncConfigs : "configured by"
    IntegrationSyncConfigs ||--|| IntegrationSyncStates : "tracks cursor"
    IntegrationSyncConfigs ||--o{ ExternalEntityMappings : "maps entities"
    IntegrationSyncConfigs ||--o{ IntegrationConflicts : "detects"
    IntegrationSyncConfigs ||--o{ IntegrationWebhookSubscriptions : "watches"

    ExternalEntityMappings ||--o{ IntegrationConflicts : "raises"
```

---

## 3. Подробная спецификация таблиц

### 3.1 `IntegrationConnections` (подключённые внешние аккаунты)
| Поле | Тип PostgreSQL | Обязательность | Описание и ограничения |
| --- | --- | --- | --- |
| `Id` | `uuid` | PK | Идентификатор подключения |
| `OwnerAccountId` | `uuid` | NOT NULL | UUID аккаунта из `sso` (без FK через границы БД) |
| `ScopeType` | `varchar(32)` | NOT NULL | `'personal'` (MVP), `'group'` / `'workspace'` (будущие) |
| `ScopeTargetId` | `varchar(64)` | NULL | Например `groupId` для административного экспорта |
| `ProviderKey` | `varchar(64)` | NOT NULL | `'google_calendar'`, `'apple_icloud'` и др. |
| `Category` | `varchar(32)` | NOT NULL | `'calendar'`, `'tasks'`, `'messaging'`, `'documents'` |
| `ExternalAccountId` | `varchar(255)` | NOT NULL | Google `sub`/email или нормализованный Apple ID / principal |
| `ExternalAccountLabel` | `varchar(255)` | NOT NULL | Отображаемая метка (маскируемая при необходимости) |
| `Status` | `varchar(32)` | NOT NULL | `connecting`, `connected`, `paused`, `degraded`, `reauthorization_required`, `error`, `disconnecting`, `disconnected` |
| `GrantedScopes` | `text[]` | NOT NULL | Фактически выданные OAuth scopes (пустой массив для CalDAV) |
| `LastHealthCheckAt` | `timestamptz` | NULL | Время последней успешной проверки связи |
| `LastErrorCode` | `varchar(64)` | NULL | Последний машинный код ошибки |
| `LastErrorMessage` | `varchar(512)` | NULL | Безопасное сообщение без секретов |
| `RowVersion` | `xid` (EF `IsRowVersion` через PostgreSQL `xmin`) | NOT NULL | Оптимистичная конкурентность при смене статуса |
| `CreatedAt` / `UpdatedAt` | `timestamptz` | NOT NULL | Временные метки в UTC |

- **Индексы и уникальность:**
  - `UX_Connections_Owner_Provider_ExtAccount`: уникальный частичный индекс на `(OwnerAccountId, ScopeType, COALESCE(ScopeTargetId, ''), ProviderKey, ExternalAccountId) WHERE Status <> 'disconnected'` — разрешает **несколько аккаунтов одного провайдера** (например, 2 разных Google-аккаунта) и повторное подключение после отключения, но запрещает дубликаты одного и того же внешнего аккаунта.
  - `IX_Connections_Owner_Status`: `(OwnerAccountId, Status)`.

### 3.2 `IntegrationCredentials` (зашифрованные учётные данные)
| Поле | Тип PostgreSQL | Обязательность | Описание |
| --- | --- | --- | --- |
| `Id` | `uuid` | PK | — |
| `ConnectionId` | `uuid` | FK UNIQUE (`ON DELETE CASCADE`) | Ссылка на `IntegrationConnections.Id` |
| `AuthKind` | `varchar(32)` | NOT NULL | `'oauth2_pkce'`, `'app_specific_password'`, `'token'` |
| `MasterKeyId` | `varchar(64)` | NOT NULL | ID KEK, которым зашифрован DEK (для ротации) |
| `EncryptedDek` | `bytea` | NOT NULL | Data Encryption Key (32 байта), зашифрованный KEK |
| `DekNonce` | `bytea` | NOT NULL | 12-байтный nonce AES-GCM для `EncryptedDek` |
| `CiphertextPayload` | `bytea` | NOT NULL | JSON `{accessToken, refreshToken, username, password}` под AES-256-GCM с AAD |
| `PayloadNonce` | `bytea` | NOT NULL | 12-байтный nonce AES-GCM для `CiphertextPayload` |
| `AccessExpiresAt` | `timestamptz` | NULL | Срок действия access token |
| `RefreshExpiresAt` | `timestamptz` | NULL | Срок refresh token (актуально для режима Testing Google) |
| `RefreshLeaseOwner` | `varchar(64)` | NULL | ID экземпляра воркера, выполняющего refresh |
| `RefreshLeaseUntil` | `timestamptz` | NULL | TTL распределённой блокировки обновления (30 сек) |
| `RotatedAt` | `timestamptz` | NOT NULL | Время последнего обновления/перешифрования |
| `Version` | `integer` | NOT NULL | Монотонно растущий счётчик (optimistic concurrency) |

- **Политика удаления и хранения:** При `DisconnectAsync` строка `IntegrationCredentials` **удаляется физически (`DELETE`)** немедленно после попытки отзыва токена у провайдера; секреты не сохраняются в логах или архивах.

### 3.3 `IntegrationOAuthStates` (одноразовые состояния OAuth + PKCE)
| Поле | Тип PostgreSQL | Обязательность | Описание |
| --- | --- | --- | --- |
| `StateHash` | `char(64)` | PK | SHA-256 от случайного `state` (256 бит) |
| `OwnerAccountId` | `uuid` | NOT NULL | Инициатор OAuth-потока |
| `ProviderKey` | `varchar(64)` | NOT NULL | Провайдер |
| `BrowserBindingHash` | `char(64)` | NOT NULL | SHA-256 от cookie `__Host-burmalstu-oauth` (защита от Login CSRF) |
| `EncryptedPkceVerifier` | `bytea` | NOT NULL | Зашифрованный `code_verifier` PKCE |
| `Nonce` | `bytea` | NOT NULL | Nonce AES-GCM |
| `RequestedDirection` | `varchar(32)` | NOT NULL | Запрошенный минимум scope (`import_only` vs `bidirectional`) |
| `RedirectPath` | `varchar(255)` | NOT NULL | Проверенный локальный путь возврата (по умолчанию `/settings/integrations`) |
| `ReconnectConnectionId` | `uuid` | NULL | Не-null при сценарии переавторизации |
| `ExpiresAt` | `timestamptz` | NOT NULL | TTL = 10 минут |
| `ConsumedAt` | `timestamptz` | NULL | Атомарно проставляется при первом callback |

### 3.4 `ExternalResources` (обнаруженные календари и ресурсы других категорий)
| Поле | Тип PostgreSQL | Обязательность | Описание |
| --- | --- | --- | --- |
| `Id` | `uuid` | PK | — |
| `ConnectionId` | `uuid` | FK (`ON DELETE CASCADE`) | Родительское подключение |
| `ResourceKind` | `varchar(32)` | NOT NULL | `'calendar'` (MVP), `'task_list'`, `'channel'`, `'database'` |
| `ExternalResourceId` | `varchar(512)` | NOT NULL | Google `calendarId` или iCloud canonical href |
| `ExternalParentId` | `varchar(512)` | NULL | Иерархия (напр. `calendar-home-set` URL) |
| `DisplayName` | `varchar(255)` | NOT NULL | Название календаря |
| `TimeZone` | `varchar(100)` | NULL | IANA TimeZone календаря |
| `AccessRole` | `varchar(32)` | NOT NULL | `'owner'`, `'writer'`, `'reader'`, `'free_busy'` |
| `IsPrimary` | `boolean` | NOT NULL | Признак основного календаря |
| `ColorHex` | `varchar(16)` | NULL | Цвет из провайдера |
| `SupportedCapabilities` | `text[]` | NOT NULL | Доступные операции конкретного ресурса |
| `MetadataJson` | `jsonb` | NOT NULL | Расширенные атрибуты (напр. `calDavHomeUrl`, `supportsVevent`) |
| `IsDeletedUpstream` | `boolean` | NOT NULL | `true`, если ресурс исчез во внешнем аккаунте |
| `DiscoveredAt` / `UpdatedAt` | `timestamptz` | NOT NULL | — |

- **Уникальность:** `(ConnectionId, ResourceKind, ExternalResourceId)`.

### 3.5 `IntegrationSyncConfigs` (правила синхронизации календаря)
| Поле | Тип PostgreSQL | Обязательность | Описание |
| --- | --- | --- | --- |
| `Id` | `uuid` | PK | — |
| `ConnectionId` | `uuid` | FK (`ON DELETE CASCADE`) | — |
| `ExternalResourceId` | `uuid` | FK UNIQUE (`ON DELETE CASCADE`) | 1 конфиг на 1 подключённый внешний ресурс |
| `OwnerAccountId` | `uuid` | NOT NULL | Денормализовано для прямой проверки ownership |
| `InternalTargetKind` | `varchar(32)` | NOT NULL | `'personal_calendar'`, `'study_plan'`, `'group_schedule_export'` |
| `InternalTargetId` | `varchar(64)` | NOT NULL | ID личного календаря или `groupId` |
| `IsEnabled` | `boolean` | NOT NULL | Включена ли синхронизация |
| `Direction` | `varchar(32)` | NOT NULL | `'import_only'`, `'export_only'`, `'bidirectional'` |
| `ConflictPolicy` | `varchar(32)` | NOT NULL | `'external_wins_with_backup'` (default), `'internal_wins'`, `'field_merge'`, `'manual'` |
| `SyncWindowPastDays` | `integer` | NOT NULL | По умолчанию `30` |
| `SyncWindowFutureDays` | `integer` | NOT NULL | По умолчанию `180` |
| `AutoSyncIntervalMinutes` | `integer` | NOT NULL | По умолчанию `15` (от 5 до 1440) |
| `SuppressAttendeeNotifications` | `boolean` | NOT NULL | По умолчанию `true` |
| `PreserveUnsupportedFields` | `boolean` | NOT NULL | По умолчанию `true` |
| `Version` | `integer` | NOT NULL | Concurrency token |
| `CreatedAt` / `UpdatedAt` | `timestamptz` | NOT NULL | — |

### 3.6 `IntegrationSyncStates` (курсоры и аренды синхронизации)
| Поле | Тип PostgreSQL | Обязательность | Описание |
| --- | --- | --- | --- |
| `SyncConfigId` | `uuid` | PK & FK (`ON DELETE CASCADE`) | 1:1 с `IntegrationSyncConfigs` |
| `SyncToken` | `text` | NULL | Google `syncToken` или CalDAV `DAV:sync-token` |
| `CollectionTag` | `varchar(255)` | NULL | CalDAV `CS:getctag` |
| `SyncPhase` | `varchar(32)` | NOT NULL | `idle`, `initial_sync`, `incremental_sync`, `full_resync`, `recovery_sync`, `blocked` |
| `PaginationCheckpointJson` | `jsonb` | NULL | `{pageToken, processedIdsCount, recoveryCutoffAt}` при прерванной пагинации |
| `LastAttemptAt` | `timestamptz` | NULL | — |
| `LastSuccessAt` | `timestamptz` | NULL | Отображается пользователю как «Последняя синхронизация» |
| `NextScheduledSyncAt` | `timestamptz` | NULL | Индексировано для `PeriodicSyncSchedulerWorker` |
| `ConsecutiveFailures` | `integer` | NOT NULL | Для эскалации статуса в `degraded` |
| `ActiveLeaseJobId` | `uuid` | NULL | Гарантирует 1 активный sync на 1 календарь |
| `ActiveLeaseUntil` | `timestamptz` | NULL | Аренда с heartbeat-продлением |
| `LastSyncStatsJson` | `jsonb` | NULL | `{created, updated, deleted, conflicts, durationMs}` |

### 3.7 `ExternalEntityMappings` (сопоставление внутренних и внешних событий)
| Поле | Тип PostgreSQL | Обязательность | Описание |
| --- | --- | --- | --- |
| `Id` | `uuid` | PK | — |
| `SyncConfigId` | `uuid` | FK (`ON DELETE CASCADE`) | — |
| `OwnerAccountId` | `uuid` | NOT NULL | — |
| `EntityKind` | `varchar(32)` | NOT NULL | `'calendar_event'` |
| `InternalEntityId` | `varchar(128)` | NOT NULL | ID события в домене портала |
| `InternalSourceKind` | `varchar(32)` | NOT NULL | `'personal_event'`, `'study_task_block'`, `'university_lesson_readonly'` |
| `ExternalEntityId` | `varchar(512)` | NOT NULL | Google `event.id` или iCalendar `UID` |
| `ExternalResourceHref` | `varchar(1024)` | NULL | Полный href `.ics` ресурса для CalDAV `PUT`/`DELETE` |
| `ExternalETag` | `varchar(255)` | NULL | Последний известный ETag внешнего ресурса |
| `InternalRevision` | `bigint` | NOT NULL | Последняя синхронизированная ревизия во внутреннем сервисе |
| `LastSyncedCanonicalHash` | `char(64)` | NOT NULL | SHA-256 от нормализованного `UnifiedCalendarEvent` |
| `LastSyncedSnapshotJson` | `jsonb` | NOT NULL | Базовый снимок для 3-way conflict detection и merge |
| `PreservedProviderRawData` | `bytea` | NULL | Сжатый снимок неизвестных полей провайдера (lossless round-trip) |
| `OriginSystem` | `varchar(16)` | NOT NULL | `'internal'` или `'external'` |
| `LastWriteOperationId` | `uuid` | NULL | ID операции нашей платформы для мгновенного распознавания эхо-webhook (sync loop guard) |
| `MappingStatus` | `varchar(24)` | NOT NULL | `'active'`, `'tombstoned'`, `'detached'`, `'conflict'` |
| `TombstonedAt` | `timestamptz` | NULL | Время логического удаления |
| `LastSyncedAt` | `timestamptz` | NOT NULL | — |

- **Индексы:**
  - `UX_Mappings_Config_External`: `(SyncConfigId, ExternalEntityId)` UNIQUE.
  - `IX_Mappings_Owner_Internal`: `(OwnerAccountId, InternalEntityId, SyncConfigId)`.
  - `IX_Mappings_Status_Tombstone`: `(MappingStatus, TombstonedAt) WHERE MappingStatus = 'tombstoned'` (для фоновой очистки старых tombstones через 90 дней).

### 3.8 `IntegrationSyncJobs` (очередь фоновых задач)
| Поле | Тип PostgreSQL | Обязательность | Описание |
| --- | --- | --- | --- |
| `Id` | `uuid` | PK | — |
| `OwnerAccountId` | `uuid` | NOT NULL | — |
| `ConnectionId` | `uuid` | FK (`ON DELETE CASCADE`) | — |
| `SyncConfigId` | `uuid` | FK NULL (`ON DELETE CASCADE`) | NULL для `webhook_renewal` или `disconnect_cleanup` |
| `JobKind` | `varchar(32)` | NOT NULL | `initial_sync`, `incremental_sync`, `manual_sync`, `webhook_sync`, `scheduled_sync`, `full_resync`, `recovery_sync`, `outbound_push`, `webhook_renewal`, `disconnect_cleanup` |
| `Status` | `varchar(24)` | NOT NULL | `pending`, `running`, `succeeded`, `retry_scheduled`, `dead_letter`, `cancelled` |
| `Priority` | `smallint` | NOT NULL | `10` (`disconnect`/`manual`), `20` (`webhook`/`outbound`), `50` (`scheduled`) |
| `DeduplicationKey` | `varchar(255)` | NOT NULL | Напр. `sync:{syncConfigId}:incremental` |
| `IdempotencyKey` | `varchar(128)` | NULL | Ключ из HTTP-заголовка для API |
| `PayloadJson` | `jsonb` | NOT NULL | Параметры задачи (напр. ID изменённого внутреннего события) |
| `Attempt` / `MaxAttempts` | `integer` | NOT NULL | `0` / `6` |
| `NextRunAt` | `timestamptz` | NOT NULL | Время готовности к захвату воркером |
| `LockedByWorker` / `LockedUntil` | `varchar(64)` / `timestamptz` | NULL | Аренда воркера |
| `StartedAt` / `CompletedAt` | `timestamptz` | NULL | — |
| `ErrorCode` / `ErrorSummary` | `varchar(64)` / `varchar(512)` | NULL | — |
| `CorrelationId` | `varchar(64)` | NOT NULL | `requestId` / W3C TraceId |
| `CreatedAt` | `timestamptz` | NOT NULL | — |

- **Ключевые индексы:**
  - `UX_Jobs_ActiveDeduplication`: `(DeduplicationKey) WHERE Status IN ('pending', 'running', 'retry_scheduled')` UNIQUE — гарантирует на уровне БД, что 50 подряд пришедших webhook'ов для одного календаря не создадут 50 дублирующих задач.
  - `IX_Jobs_Claim`: `(Status, NextRunAt, Priority)` для выборки `FOR UPDATE SKIP LOCKED`.

### 3.9 `IntegrationWebhookSubscriptions`
| Поле | Тип PostgreSQL | Обязательность | Описание |
| --- | --- | --- | --- |
| `Id` | `uuid` | PK | — |
| `ConnectionId` | `uuid` | FK (`ON DELETE CASCADE`) | — |
| `SyncConfigId` | `uuid` | FK (`ON DELETE CASCADE`) | — |
| `ProviderKey` | `varchar(64)` | NOT NULL | — |
| `ExternalChannelId` | `varchar(128)` | UNIQUE NOT NULL | UUID канала (`X-Goog-Channel-ID`) |
| `ExternalResourceId` | `varchar(255)` | NOT NULL | `X-Goog-Resource-ID` от провайдера |
| `VerifierTokenHash` | `char(64)` | NOT NULL | SHA-256 секретного `X-Goog-Channel-Token` |
| `LastMessageNumber` | `bigint` | NOT NULL | Монотонный счётчик защиты от replay |
| `Status` | `varchar(24)` | NOT NULL | `active`, `renewing`, `expired`, `stopped`, `failed` |
| `ExpiresAt` | `timestamptz` | NOT NULL | Индексировано |
| `RenewAfterAt` | `timestamptz` | NOT NULL | `ExpiresAt - 24h`, индексировано |
| `LastNotificationAt` | `timestamptz` | NULL | — |
| `CreatedAt` | `timestamptz` | NOT NULL | — |

### 3.10 `IntegrationConflicts`
| Поле | Тип PostgreSQL | Обязательность | Описание |
| --- | --- | --- | --- |
| `Id` | `uuid` | PK | — |
| `SyncConfigId` | `uuid` | FK (`ON DELETE CASCADE`) | — |
| `MappingId` | `uuid` | FK (`ON DELETE CASCADE`) | — |
| `OwnerAccountId` | `uuid` | NOT NULL | Индексировано |
| `ConflictType` | `varchar(48)` | NOT NULL | `concurrent_field_edit`, `delete_vs_update`, `recurrence_exception_mismatch`, `calendar_moved_or_deleted`, `permission_downgraded` |
| `Status` | `varchar(24)` | NOT NULL | `pending_user`, `auto_resolved_with_backup`, `resolved_internal`, `resolved_external`, `dismissed` |
| `AppliedPolicy` | `varchar(32)` | NOT NULL | Политика на момент фиксации |
| `BaseSnapshotJson` | `jsonb` | NULL | Последнее согласованное состояние |
| `InternalSnapshotJson` | `jsonb` | NULL | Снимок версии в портале |
| `ExternalSnapshotJson` | `jsonb` | NULL | Снимок версии во внешнем календаре |
| `ConflictingFields` | `text[]` | NOT NULL | Например `["title", "startsAt", "location"]` |
| `ResolvedAt` / `ResolvedByAccountId` | `timestamptz` / `uuid` | NULL | — |
| `CreatedAt` | `timestamptz` | NOT NULL | — |

### 3.11 `IntegrationOutboxMessages` (Transactional Outbox)
| Поле | Тип PostgreSQL | Обязательность | Описание |
| --- | --- | --- | --- |
| `Id` | `uuid` | PK | — |
| `Topic` | `varchar(128)` | NOT NULL | Напр. `integrations.events.v1` |
| `PartitionKey` | `varchar(128)` | NOT NULL | `OwnerAccountId` |
| `EventType` | `varchar(64)` | NOT NULL | Тип события |
| `PayloadJson` | `jsonb` | NOT NULL | Контракт события без секретов |
| `CreatedAt` | `timestamptz` | NOT NULL | — |
| `PublishedAt` | `timestamptz` | NULL | Индекс `WHERE PublishedAt IS NULL` |

### 3.12 `IntegrationAuditLogs` (неизменяемый аудит)
| Поле | Тип PostgreSQL | Обязательность | Описание |
| --- | --- | --- | --- |
| `Id` | `uuid` | PK | — |
| `OwnerAccountId` | `uuid` | NOT NULL | Индексировано |
| `ConnectionId` | `uuid` | NULL | Не удаляется каскадно при `keep_detached`, затирается только при `DELETE /data` |
| `ActorAccountId` | `uuid` | NULL | Пользователь или system worker |
| `Action` | `varchar(64)` | NOT NULL | `connection.created`, `oauth.refreshed`, `sync.failed`, `connection.disconnected`, `data.purged` |
| `Outcome` | `varchar(16)` | NOT NULL | `success`, `failure` |
| `ErrorCode` | `varchar(64)` | NULL | — |
| `MetadataJson` | `jsonb` | NOT NULL | Безопасные метаданные (IP hash, счётчики, `requestId`; ПДн и секреты запрещены) |
| `OccurredAt` | `timestamptz` | NOT NULL | Индексировано `(OwnerAccountId, OccurredAt DESC)` |

---

## 4. Политика хранения данных и конкурентный доступ

1. **Конкурентный доступ (три уровня защиты):**
   - HTTP-команды изменения конфигураций и статусов: оптимистичная блокировка через `xmin` (`RowVersion`) / `Version`.
   - Исполнение задач синхронизации: выборка задач через `FOR UPDATE SKIP LOCKED` + эксклюзивный `ActiveLeaseJobId` / `ActiveLeaseUntil` на `IntegrationSyncStates` (не более 1 воркера на 1 `SyncConfigId`).
   - Обновление OAuth-токенов: распределённая аренда `RefreshLeaseOwner` / `RefreshLeaseUntil` на строке `IntegrationCredentials`.
2. **Сроки хранения (Retention Policy):**
   - `IntegrationCredentials`: удаляются немедленно при отключении.
   - `IntegrationOAuthStates`: очищаются фоновой задачей через 24 часа после `ExpiresAt`.
   - `IntegrationOutboxMessages`: удаляются через 7 дней после `PublishedAt`.
   - `IntegrationSyncJobs` (в статусах `succeeded`/`cancelled`): архивируются/очищаются через 30 дней.
   - `ExternalEntityMappings` в статусе `tombstoned`: удаляются через 90 дней.
   - `IntegrationAuditLogs`: хранятся 180 дней (либо удаляются по явному GDPR-запросу `DELETE /connections/{id}/data` с сохранением только обезличенного факта вызова очистки).

---

## 5. План миграций EF Core 10

По стандарту `backend/sso` ([database-schema.md](../../backend/sso/docs/database-schema.md)):
1. **Миграция `0001_InitialIntegrationsSchema`:** создаёт все 12 таблиц, частичные уникальные индексы (`UX_Connections_Owner_Provider_ExtAccount`, `UX_Jobs_ActiveDeduplication`) и индексы выборки.
2. **Применение:** отдельный init-контейнер `integrations-migrate` (команда `["migrate"]`) в `infra/compose/compose.yaml`, запускающийся после `healthcheck` `integrations-db` и до старта `integrations`.
3. **Проверка в CI:** интеграционные тесты на изолированной тестовой БД применяют миграции на пустую БД, проверяют идемпотентность повторного запуска (`migrate` × 2), сверяют модель с `IntegrationsDbContextModelSnapshot` и удаляют временную БД.
4. **Откат:** поддерживается снятием согласованного дампа PostgreSQL перед обновлением версии образа; миграции проектируются исключительно аддитивно (expand-and-contract).
