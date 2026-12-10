# 14. Наблюдаемость и эксплуатация (Observability & Runbooks)

---

## 1. Структурное логирование и защита персональных данных

Сервис пишет логи в формате JSON в `stdout` (для сбора контейнером Docker/платформой) с обязательным пробросом идентификаторов корреляции (`requestId` как в `backend/sso`, W3C `traceId`/`spanId`, `connectionId`, `syncConfigId`, `jobId`, `providerKey`).

### Жёсткий чёрный список (Log Redaction Policy)
`SecretRedactingLogProcessor` и правила DTO гарантируют, что в логи **никогда не попадают**:
- OAuth `access_token`, `refresh_token`, `code`, `code_verifier`, `client_secret`, заголовки `Authorization` и `Cookie`;
- Apple App-Specific Passwords (`xxxx-xxxx-xxxx-xxxx`) и зашифрованные ключи/DEK;
- Сырые тела HTTP-ответов Google/CalDAV/ICS;
- Заголовки, описания, места проведения событий и email-адреса участников/организаторов (`ExternalAccountLabel` при логировании маскируется, напр. `s***@gmail.com`).

---

## 2. Метрики (OpenTelemetry / Prometheus) и распределённый трейсинг

| Метрика | Тип | Метки (Labels) | Назначение |
| --- | --- | --- | --- |
| `integrations_sync_duration_seconds` | Histogram | `provider`, `job_kind`, `outcome` | Латентность циклов синхронизации |
| `integrations_sync_events_total` | Counter | `provider`, `direction`, `action` (`create/update/delete/skip`) | Пропускная способность синхронизации |
| `integrations_provider_requests_total` | Counter | `provider`, `operation`, `status_code`, `error_category` | Отслеживание отказов и `429`/`403` rate limits |
| `integrations_token_refresh_total` | Counter | `provider`, `outcome` (`success`, `invalid_grant`, `transient_fail`) | Мониторинг здоровья OAuth refresh |
| `integrations_webhook_requests_total` | Counter | `provider`, `outcome` (`accepted`, `deduplicated`, `invalid_sig`, `unknown_channel`) | Контроль входящих webhooks |
| `integrations_jobs_queue_depth` | Gauge | `status` (`pending`, `retry_scheduled`, `dead_letter`) | Глубина очереди и задержка |
| `integrations_connections_total` | Gauge | `provider`, `status` | Текущее распределение подключений по статусам |
| `integrations_conflicts_total` | Counter | `provider`, `conflict_type`, `resolution` | Частота конфликтов и ручных разборов |

**Distributed Tracing:** `api_gateway` → `integrations (--mode=api)` → `IntegrationSyncJobs (CorrelationId / TraceParent)` → `integrations (--mode=worker)` → `Kafka` и внешние `HttpClient`. На всех внешних спанах тегируются `provider.key`, `http.status_code`, `sync.config_id` (без URL с токенами).

---

## 3. Health Checks и правила алертинга

| Endpoint | Проверка | Ожидаемый ответ |
| --- | --- | --- |
| `GET /health/live` | Процесс жив, DI-хост отвечает | `200 {"status":"live"}` |
| `GET /health/ready` | Проверка `SELECT 1` к `integrations-db`, доступность `sso` (`/health/ready`), для `--mode=worker` проверка свежести цикла polling и Kafka producer | `200 {"status":"ready"}` или `503` (как в [backend/sso](../../backend/sso/docs/api-schema.md)) |

### Пороги алертинга
| Алерт | Условие | Уровень |
| --- | --- | --- |
| **Рост DLQ задач** | `integrations_jobs_queue_depth{status="dead_letter"} > 10` за 15 мин | Warning (Page при > 100) |
| **Всплеск сбоев Token Refresh** | `rate(integrations_token_refresh_total{outcome!="success"}[10m]) > 5%` | Critical (подозрение на отзыв client secret или массовый сбой OAuth) |
| **Задержка очереди (Lag)** | Возраст старейшей задачи `pending` > 5 мин (при отсутствии `NextRunAt` в будущем) | Warning (> 15 мин Critical) |
| **Массовый Rate Limit у провайдера** | `integrations_provider_requests_total{error_category="RateLimited"}` > 20/мин | Warning |
| **Истечение подписок Webhooks** | Наличие активных `IntegrationWebhookSubscriptions` с `ExpiresAt < now() + 2h` | Critical |

---

## 4. Операционные Runbooks (диагностика без доступа к секретам)

### Runbook 1: Диагностика конкретного проблемного подключения (`connectionId`)
1. Получить агрегированную карточку через админ-запрос или read-only выборку в БД **только по несекретным таблицам** (`IntegrationConnections`, `IntegrationSyncConfigs`, `IntegrationSyncStates`, `IntegrationSyncJobs`, `IntegrationAuditLogs` — таблица `IntegrationCredentials` исключена из диагностических отчётов!).
2. Отфильтровать структурированные логи по `connectionId` и последнему `correlationId`.
3. Проверить `LastErrorCode` и `SyncPhase`: при `provider_reauth_required` — причина на стороне пользователя (отзыв в Google/Apple), при `RateLimited` — проверить число параллельных задач пользователя.

### Runbook 2: Массовые `401 / invalid_grant` на Google Calendar
1. Проверить статус OAuth-приложения в Google Cloud Console: если проект всё ещё в режиме **Testing**, все `refresh_token` автоматически сгорают каждые **7 дней** ([01-research.md](01-research.md)).
2. Проверить, не был ли перевыпущен `GOOGLE_OAUTH_CLIENT_SECRET` без обновления в `.env`/секретах.
3. После устранения причины перевести затронутые подключения в `reauthorization_required` и уведомить пользователей через событие Kafka.

### Runbook 3: Деградация или throttling Apple iCloud CalDAV (`429` / `503`)
1. Проверить метрику `integrations_provider_requests_total{provider="apple_icloud"}`.
2. Временно увеличить `AppleCalDavOptions:DefaultPollingIntervalMinutes` (например, с 15 до 30 мин) и снизить глобальный лимит конкурентных воркеров к `*.icloud.com`.
3. Воркеры автоматически разнесут запросы с помощью `exponential backoff + jitter`.

### Runbook 4: Массовые `410 Gone` или подозрение на пропуск Webhooks Google
1. Проверить доступность публичного HTTPS-адреса `PUBLIC_WEBHOOK_BASE_URL` через `api_gateway` снаружи (`POST /api/v1/integrations/webhooks/google_calendar` без валидного токена должен давать `401` / `410`, а не `502`/`504`/`404`).
2. Проверить логи `WebhookRenewalWorker` и количество активных подписок `status='active'`.
3. При необходимости запустить ручной trigger резервной синхронизации (или дождаться 6-часового fallback-цикла) — движок сам восстановит курсоры через `RecoverySync`.

### Runbook 5: Зависание воркеров / перезапуск после сбоя БД
1. Проверить `/health/ready` и статус пула соединений PostgreSQL.
2. Задачи со старым `LockedUntil < now()` автоматически разблокируются в течение 60 сек; при необходимости экстренного перезапуска достаточно пересоздать контейнер `integrations` (`docker compose --project-directory . -f infra/compose/compose.yaml up -d --build integrations`), целостность данных сохраняется благодаря транзакционности `PaginationCheckpointJson` и `Outbox`.
