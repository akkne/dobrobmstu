# 13. Фоновые задачи и надёжность (Background Jobs & Reliability)

---

## 1. Механизм очередей и планирования

В соответствии с принципом отказа от преждевременного усложнения ([03-system-architecture.md](03-system-architecture.md)) для очереди синхронизации **не вводится Redis/RabbitMQ**:
- **Очередь задач** реализована в PostgreSQL 17 поверх таблицы `IntegrationSyncJobs` с выборкой батчей через `FOR UPDATE SKIP LOCKED` (позволяет запускать несколько реплик `--mode=worker` без дублирующего захвата).
- **Apache Kafka** (уже присутствующий в `infra/compose/compose.yaml`) используется для шины доменных событий (`integrations.events.v1` через Transactional Outbox) и приёма событий изменений от внутреннего расписания.

---

## 2. Жизненный цикл задачи (Job Lifecycle)

```mermaid
stateDiagram-v2
    [*] --> Pending : EnqueueAsync (проверка DeduplicationKey)
    Pending --> Running : Worker CLAIM (SKIP LOCKED + LockedUntil)
    Running --> Succeeded : Выполнено без ошибок
    Running --> RetryScheduled : Временный сбой (TransientNetwork / RateLimited)
    RetryScheduled --> Running : NextRunAt наступил (backoff + jitter)
    Running --> DeadLetter : Исчерпаны MaxAttempts или невосстановимый сбой
    Pending --> Cancelled : Пользователь отключил/поставил на паузу
    RetryScheduled --> Cancelled : Пользователь отключил/поставил на паузу
    DeadLetter --> Pending : Ручной Replay оператора / после Reconnect
```

---

## 3. Политики повторов, таймауты, дедупликация и DLQ

### 3.1 Стратегия повторов (`Exponential Backoff with Full Jitter`)

Формула задержки для попытки `attempt` (начиная с 1):
$$\text{delay} = \text{random}(0, \min(\text{MaxDelay}, \text{BaseDelay} \times 2^{\text{attempt}-1}))$$

| Категория ошибки | `BaseDelay` | `MaxDelay` | `MaxAttempts` | Особое правило |
| --- | --- | --- | --- | --- |
| `TransientNetwork` (`5xx`, timeout) | 15 сек | 30 мин | 6 | После 3-й неудачной попытки статус подключения → `degraded`. |
| `RateLimited` (`429`, Google `403` quota) | 30 сек | 60 мин | 8 | Если провайдер прислал заголовок `Retry-After`, использовать $\max(\text{RetryAfter}, \text{delay})$. |
| `SyncTokenExpired` (`410 Gone`) | 0 сек | 0 сек | 1 | Не считается ошибкой повтора: в текущей задаче сразу запускает `RecoverySync`. |
| `AuthenticationExpired` / `PermissionDenied` | — | — | **0 (не повторять)** | Немедленный перевод в `reauthorization_required` / `error`. |

### 3.2 Таймауты и восстановление после падения воркера
- **HTTP-таймаут одного запроса к провайдеру:** 15 сек (discovery/event GET/PUT), 30 сек (пагинация больших списков).
- **Максимальная аренда задачи (`LockedUntil`):** 120 сек. Если задача пагинирует большой календарь дольше 60 сек, воркер продлевает `LockedUntil` и `IntegrationSyncStates.ActiveLeaseUntil` каждые 30 сек (heartbeat).
- **Crash recovery после перезапуска:** Отдельный фоновый sweep раз в 60 сек находит зависшие задачи (`Status = 'running' AND LockedUntil < now()`), возвращает их в `retry_scheduled` (увеличивая `Attempt`) и освобождает `ActiveLeaseJobId`. Обработанные страницы восстанавливаются из `PaginationCheckpointJson`.

### 3.3 Дедупликация и Dead Letter Queue (DLQ)
- Частичный уникальный индекс `UX_Jobs_ActiveDeduplication` (`WHERE Status IN ('pending', 'running', 'retry_scheduled')`) на `DeduplicationKey` гарантирует, что если за 5 секунд пришло 20 webhook-уведомлений или пользователь кликнул «Обновить» параллельно с фоновым планировщиком, в очереди будет только **одна** активная задача на календарь.
- Если во время выполнения текущей задачи (`Status = 'running'`) пришёл новый webhook, `DeduplicationKey` для следующего инкрементального прогона маркируется или дозапускается сразу по завершении текущей аренды, чтобы не пропустить изменение, произошедшее во время синхронизации.
- Задачи в `dead_letter` сохраняют контекст ошибки на 30 дней, отображаются в метриках алертинга и могут быть повторно запущены после исправления причины (`ReplayDeadLetterAsync` или автоматически при `ReconnectAsync`).

---

## 4. Rate Limiting и защита от перегрузки

| Уровень ограничения | Механизм и значения по умолчанию |
| --- | --- |
| **Защита внешнего провайдера (Global & Per-Account)** | • Google: передача `quotaUser=<ownerAccountId>`, ограничение параллелизма на одно подключение `max_concurrency = 2`, встроенный token bucket ≤ 120 req/min на пользователя (существенно ниже квоты 600 QPM).<br>• Apple CalDAV: строгая последовательность запросов на 1 аккаунт (`max_concurrency = 1`), лимит ≤ 30 req/min на аккаунт и батчи `calendar-multiget` ≤ 50 hrefs. |
| **Защита от злоупотреблений одного пользователя** | • Не более 1 ручной синхронизации раз в 30 сек на календарь.<br>• Не более 5 подключённых внешних аккаунтов и 15 активных `SyncConfigs` на одного пользователя (конфигурируемо).<br>• Очередь воркера использует fair scheduling по `OwnerAccountId` (чтобы массовый импорт одного пользователя не задерживал остальных). |

---

## 5. Продление Webhooks и резервный контур синхронизации

1. **Автоматическое продление Google `events.watch`:**
   - Канал живёт ~7 дней; при регистрации `RenewAfterAt = ExpiresAt - 24h`.
   - `WebhookRenewalWorker` раз в 15 минут выбирает подписки с `Status = 'active' AND RenewAfterAt <= now()`.
   - Создаёт **новый** канал с новым `ExternalChannelId` и только после успешного ответа Google атомарно активирует его в БД и вызывает `UnsubscribeAsync` (`channels.stop`) для старого канала (overlap гарантирует 0% пропущенных событий в момент смены).
2. **Резервная синхронизация при пропущенных уведомлениях:**
   - Даже если у Google-календаря активен webhook, `PeriodicSyncSchedulerWorker` планирует фоновый инкрементальный прогон каждые **6 часов** (`FallbackPollingInterval = 6h`). Это гарантирует консистентность при временном падении входящего трафика, сбоях DNS или тихих сбросах канала на стороне провайдера.
   - Для Apple iCloud (без webhooks) по умолчанию используется адаптивный polling: **15 минут** (либо 5 минут для активных аккаунтов и 30 минут, если 3 суток не было изменений `getctag`).
