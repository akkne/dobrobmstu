# 08. Механизм синхронизации (Synchronization Engine)

---

## 1. Направления и режимы запуска

### 1.1 Поддерживаемые направления (`SyncDirection`)
1. **`import_only` (Внешний календарь → Burmalstu):** Импорт событий из Google/Apple в личный календарь пользователя. Внутренние изменения обратно не отправляются. Минимальный scope Google — `calendar.events.readonly`.
2. **`export_only` (Burmalstu → Внешний календарь):** Односторонний экспорт учебного расписания группы или личного планировщика во внешний календарь. Входящие изменения внешнего календаря не перезаписывают портал (единственный допустимый режим для `university_lesson_readonly`).
3. **`bidirectional` (Двусторонняя синхронизация):** Полный обмен между личным календарём/планировщиком портала и внешним календарём с 3-сторонним разрешением конфликтов. Разрешается только при правах внешнего календаря `writer`/`owner` и записываемом внутреннем источнике (`personal_event` или `study_task_block`).

### 1.2 Семь сценариев запуска
| Триггер | Когда срабатывает | Поведение курсора |
| --- | --- | --- |
| **Initial Sync** | Сразу после настройки `IntegrationSyncConfigs` | Чтение окна `[-30d; +180d]` (`singleEvents=false`) постранично; сохранение финального `SyncToken` / `CollectionTag`. |
| **Incremental Sync** | Базовый режим после Initial Sync | Передача `SyncToken` / `DAV:sync-collection`; загрузка только изменённых и удалённых элементов. |
| **Scheduled Sync** | По расписанию `AutoSyncIntervalMinutes` (5–1440 мин) | Основной канал для Apple CalDAV (с быстрым `getctag`-чеком) и резервный контур для Google (раз в 6 ч). |
| **Manual Sync** | Кнопка «Синхронизировать сейчас» в UI | Высокий приоритет (`Priority=10`), дедуплицируется с активным sync того же календаря; cooldown 30 сек. |
| **Webhook-triggered Sync** | Приход уведомления Google `events.watch` | Ставит дедуплицированный `webhook_sync` (`Priority=20`); запускает Incremental Sync. |
| **Full Resync** | Явная команда пользователя или после изменения настроек направления | Полный обход окна без изменения `ExternalEntityMappings` там, где события совпадают, и досинхронизация недостающих. |
| **Recovery Sync** | Автоматически при получении `410 Gone` (Google) или `<DAV:valid-sync-token/>` (CalDAV) | Сброс старого `SyncToken`, постраничная загрузка полного окна с фиксацией отсутствующих в новом окне маппингов как `tombstoned`, сохранение нового токена. |

---

## 2. Строгие границы синхронизации (Anti-Leakage Boundaries)

1. **Изоляция между аккаунтами:** Каждый `IntegrationSyncConfigs` жёстко связывает **один** `ExternalResourceId` с **одним** `(InternalTargetKind, InternalTargetId)` в пределах одного `OwnerAccountId`. Движок никогда не переливает события из Google-аккаунта А в Google-аккаунт Б или Apple-аккаунт.
2. **Защита авторитетного расписания вуза:** События с `InternalSourceKind = university_lesson_readonly` (пары группы из МГТУ) доступны только в режиме `export_only`. Если пользователь удалит или изменит пару в своём Google/Apple календаре, при следующем `RecoverySync` или `FullResync` движок **не удаляет пару из портала**, а помечает внешний маппинг или восстанавливает копию по настройке пользователя.
3. **Запрет межпользовательского смешения:** Запрос к `ICalendarDomainPort` всегда передаёт `OwnerAccountId` владельца подключения.

---

## 3. Защита от зацикливания (Sync Loop Prevention)

Классическая проблема двусторонней синхронизации: *Портал обновляет событие в Google → Google шлёт webhook «событие изменилось» → Портал видит изменение и снова пишет в Google*. Защита построена в **3 независимых уровня**:

1. **Уровень 1 — Тег операции и проверка ETag:** При записи во внешний календарь платформа генерирует `OperationId` (UUID) и:
   - в Google пишет его в `extendedProperties.private["burmalstuOpId"]`;
   - в CalDAV сохраняет новый `ETag` ответа `PUT` в `ExternalEntityMappings.ExternalETag` и ставит `X-BURMALSTU-OP` в `.ics`.
   Когда приходит инкрементальное событие с таким же `ETag` или `burmalstuOpId == LastWriteOperationId`, оно распознаётся как собственное эхо и пропускается (обновляется только `ETag`, без записи во внутренний домен).
2. **Уровень 2 — Сравнение канонического хэша (`LastSyncedCanonicalHash`):** Даже если внешний провайдер нормализовал поля (например, переупорядочил строки в `RRULE` или добавил дефолтное поле), вычисляется `SHA256(UnifiedCalendarEvent)` от канонического представления. Если `ExternalCanonicalHash == LastSyncedCanonicalHash`, смысловых изменений нет — запись во внутренний домен не выполняется.
3. **Уровень 3 — Маркировка источника при Outbound Push:** Входящие изменения, применённые в `ICalendarDomainPort` со стороны интеграции, помечаются флагом `originatedFromIntegrationSyncConfigId`. Потребитель Kafka `KafkaDomainEventConsumer` игнорирует эхо-событие для породившего его `SyncConfigId`.

---

## 4. Идемпотентность, пагинация, tombstones и транзакционная согласованность

- **Захват аренды календаря:** В начале `ExecuteJobAsync` воркер атомарно устанавливает `IntegrationSyncStates.ActiveLeaseJobId = job.Id, ActiveLeaseUntil = now + 120s`. Если календарь уже синхронизируется другим воркером, задача перепланируется с короткой задержкой (10 сек) без конфликта.
- **Пагинация с контрольными точками:**
  - Если на 3-й странице из 5 (по 2500 событий) провайдер вернул `503` или `429`, обработанные страницы 1–2 уже зафиксированы в `ExternalEntityMappings`, а `PaginationCheckpointJson` сохраняет `{nextPageToken, tempUpdatedIds}`. Повтор задачи продолжает с `pageToken` 3-й страницы (для Google `syncToken` появляется только на **последней** странице).
  - Во время незавершённого `InitialSync` / `RecoverySync` новый `SyncToken` не сохраняется до последней страницы.
- **Обработка удалений (Tombstones):**
  - В Google удалённые события при `showDeleted=true` приходят со статусом `status: "cancelled"` и **только** полями `id`, `status` (без `summary`/`start`). По `ExternalEntityId` ищется строка в `ExternalEntityMappings`: событие удаляется (или отвязывается) во внутреннем домене, а маппинг переводится в `MappingStatus = 'tombstoned'` с `TombstonedAt = now`.
  - В Apple CalDAV при `DAV:sync-collection` удалённые события приходят в ответе `207 Multi-Status` с элементом `<D:status>HTTP/1.1 404 Not Found</D:status>` на соответствующем `href`.
  - При `RecoverySync` (полное окно без удалённых событий) события, имеющие `MappingStatus = 'active'` в окне `[-30d; +180d]`, но отсутствующие в свежей выдаче провайдера, трактуются как удалённые upstream.
- **Transactional Outbox:** Любое обновление `IntegrationSyncStates`, `ExternalEntityMappings` и публикация доменного события для Kafka (`integration.sync.completed` / `integration.conflict.detected`) происходят в **одной** транзакции PostgreSQL (`ITransaction`). При отказе брокера Kafka события не теряются и досылаются `OutboxPublisherWorker`.

---

## 5. Sequence-диаграммы ключевых сценариев

### 5.1 Первичная синхронизация (Initial Sync) с пагинацией

```mermaid
sequenceDiagram
    autonumber
    participant W as SyncJobWorkerPool
    participant Eng as SynchronizationEngine
    participant Cred as CredentialManager
    participant Prov as ProviderAdapter
    participant Dom as ICalendarDomainPort
    participant DB as integrations-db

    W->>Eng: ExecuteJobAsync(InitialSync)
    Eng->>DB: Захват аренды IntegrationSyncStates (ActiveLeaseJobId)
    Eng->>Cred: GetValidCredentialsAsync(ConnectionId)
    Cred-->>Eng: DecryptedCredentials (с refresh при необходимости)
    loop Пока есть nextPageToken
        Eng->>Prov: ListEventsWindowAsync(calendarId, window, pageToken)
        Prov-->>Eng: CalendarEventsPage(events, nextPageToken, nextSyncToken?)
        Eng->>Dom: BatchUpsertImportedEventsAsync(ownerId, targetId, events)
        Dom-->>Eng: InternalIds + NewRevisions
        Eng->>DB: Транзакция: UPSERT ExternalEntityMappings + Checkpoint(pageToken)
    end
    Eng->>DB: Сохранить final SyncToken, SyncPhase=idle, LastSuccessAt, Outbox event
```

### 5.2 Webhook Google → Инкрементальная синхронизация и защита от 410 Gone

```mermaid
sequenceDiagram
    autonumber
    participant Google as Google Calendar
    participant WH as WebhookRouter
    participant DB as integrations-db
    participant Eng as SynchronizationEngine
    participant Dom as ICalendarDomainPort

    Google->>WH: POST /webhooks/google_calendar (X-Goog-Channel-ID, Token, Message-Number)
    WH->>DB: Проверка подписки, TokenHash и MessageNumber > LastMessageNumber
    WH->>DB: Enqueue IntegrationSyncJobs (DeduplicationKey, Priority=20)
    WH-->>Google: 202 Accepted (< 200 ms)

    Note over Eng: Воркер забирает задачу через SKIP LOCKED
    Eng->>Google: events.list(syncToken, showDeleted=true)
    alt Валидный syncToken (200 OK)
        Google-->>Eng: Изменённые события + status=cancelled + nextSyncToken
        Eng->>Eng: SyncLoopGuard (пропуск эха по burmalstuOpId / hash)
        Eng->>Dom: Применить изменения и удаления (или передать конфликт)
        Eng->>DB: Обновить маппинги + сохранить nextSyncToken
    else Токен истёк (410 Gone)
        Google-->>Eng: 410 Gone (SyncTokenExpired)
        Eng->>DB: Сброс SyncToken, переход в SyncPhase=recovery_sync
        Eng->>Google: Полная выборка окна с showDeleted=false + singleEvents=false
        Eng->>Dom: Сверка, восстановление/tombstones недостающих записей
        Eng->>DB: Сохранить свежий nextSyncToken + очистить аренду
    end
```

### 5.3 Исходящее изменение из портала → Outbound Push (Google / Apple)

```mermaid
sequenceDiagram
    autonumber
    participant Dom as Внутренний календарь портала
    participant Kafka as Kafka (calendar.events.v1)
    participant Cons as KafkaDomainEventConsumer
    participant DB as integrations-db
    participant Eng as SynchronizationEngine
    participant Prov as Google / Apple Adapter

    Dom->>Kafka: EventUpdated(ownerId, internalEntityId, revision, originSyncConfigId?)
    Cons->>DB: Найти активные SyncConfigs (Direction IN export_only, bidirectional)
    Cons->>Cons: Исключить originSyncConfigId (SyncLoopGuard Level 3)
    Cons->>DB: Enqueue outbound_push job (DeduplicationKey = push:syncConfig:entity)
    Eng->>DB: Загрузить Mapping + SyncConfig + Credentials
    Eng->>Prov: UpdateEventAsync(..., expectedETag, sendUpdates=none / без ATTENDEE)
    alt 200/204 OK
        Prov-->>Eng: ExternalWriteResult(newETag, rawData)
        Eng->>DB: Обновить ETag, InternalRevision, LastSyncedCanonicalHash, LastWriteOperationId
    else 412 Precondition Failed (ETag устарел)
        Prov-->>Eng: PreconditionFailed
        Eng->>Prov: GetEventAsync (свежая внешняя версия)
        Eng->>Eng: ConflictResolutionEngine (3-way diff: Base vs Internal vs External)
    end
```

### 5.4 Цикл опроса Apple iCloud CalDAV (`getctag` → `sync-collection` → `multiget`)

```mermaid
sequenceDiagram
    autonumber
    participant Eng as SynchronizationEngine
    participant Apple as AppleCalDavProvider (caldav.icloud.com)
    participant DB as integrations-db

    Eng->>Apple: PROPFIND <calendar-url> (Depth: 0, CS:getctag, DAV:sync-token)
    Apple-->>Eng: 207 Multi-Status (ctag, sync-token)
    alt ctag совпадает с CollectionTag в БД
        Eng->>DB: Обновить LastAttemptAt/LastSuccessAt, завершить за 1 запрос
    else ctag изменился
        Eng->>Apple: REPORT <calendar-url> (DAV:sync-collection с прошлым sync-token)
        Apple-->>Eng: 207 Multi-Status (список changed href + getetag, deleted href 404, new sync-token)
        loop Батчами по 50 changed href
            Eng->>Apple: REPORT <calendar-url> (CALDAV:calendar-multiget)
            Apple-->>Eng: 207 Multi-Status (VCALENDAR .ics тела + ETag)
        end
        Eng->>Eng: Парсинг RFC 5545 + маппинг мастер-VEVENT и RECURRENCE-ID
        Eng->>DB: Применить diff + обновить CollectionTag и SyncToken
    end
```
