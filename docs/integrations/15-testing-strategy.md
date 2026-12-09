# 15. Стратегия тестирования (Testing Strategy)

---

## 1. Пирамида тестирования и соответствие стандартам портала

По правилам [docs/code-style.md](../code-style.md) и [решению 0004/0009](../decisions/0009-service-directories.md):
- **Unit (`backend/integrations/tests/unit/`):** чистая логика домена, нормализация дат/DST/RRULE, 3-way diff, трансляция ошибок, маскирование логов, валидация SSRF и XML (с фейковым `TimeProvider`).
- **Provider Contract Tests (`tests/unit/` + golden fixtures):** тестирование `GoogleCalendarProvider` и `AppleCalDavProvider` против эталонных JSON/XML/ICS фикстур и WireMock / локального CalDAV-сервера (Radicale/mock) для проверки точных HTTP-заголовков (`If-Match`, `sendUpdates=none`, `PROPFIND Depth`, `DAV:sync-collection`).
- **Integration (`backend/integrations/tests/integration/`):** прогон через `WebApplicationFactory` и реальную тестовую БД **PostgreSQL 17** (изолированная БД со случайным именем на тест, двойное применение миграций EF Core, проверка `DbContext` против снимка, `SKIP LOCKED`, конкурентные транзакции, AES-GCM шифрование, `SsrfSafeHttpHandlerFactory`).
- **API & E2E (`тесты/` + Playwright в `frontend/`):** прохождение через `api_gateway` + `sso` + `integrations`, проверка интерфейса на **RU и EN** с переключением темы Light/Dark (`Playwright` по роли и доступному имени).
- **Security, Chaos & Load:** проверка запрета SSRF/XXE/IDOR/CSRF, отказоустойчивость при падении воркера/БД и нагрузочное тестирование очереди `SKIP LOCKED`.

---

## 2. Матрица 14 обязательных тестовых сценариев

| № | Сценарий | Предусловие и действие | Ожидаемый проверяемый результат |
| --- | --- | --- | --- |
| **T-01** | **Повторное получение одинаковых событий** | Двукратный приём одного и того же payload от Google/Apple с тем же `ETag` или эквивалентным каноническим содержанием. | `LastSyncedCanonicalHash` совпадает; 0 повторных записей в `ICalendarDomainPort`, 0 дубликатов маппинга, счётчик `skipped` инкрементирован. |
| **T-02** | **Дублированные и пропущенные webhooks** | 1) Отправить 10 одинаковых webhook подряд (`MessageNumber = 5, 5, 5...`).<br>2) Пропустить уведомления, затем дождаться fallback/ручного sync. | 1) `DeduplicationKey` порождает 1 задачу `webhook_sync`; повторные `MessageNumber <= LastMessageNumber` отбрасываются с `202`.<br>2) Инкрементальный запрос по `SyncToken` догружает все пропущенные изменения. |
| **T-03** | **Истёкшие и отозванные токены** | 1) Истёкший `accessToken` + валидный `refreshToken`.<br>2) Ответ `400 invalid_grant` на refresh или `401` от Apple CalDAV. | 1) Один поток захватывает refresh lease, обновляет токен и все задачи завершаются.<br>2) Перевод подключения в `reauthorization_required`, прекращение повторов, отправка события уведомления. |
| **T-04** | **Rate limits (`429` / `403 rateLimitExceeded`)** | Провайдер отвечает `429` с `Retry-After: 45` (или `403 userRateLimitExceeded`). | Задача переходит в `retry_scheduled` на `now + >= 45s` с джиттером; `IntegrationSyncStates` не теряет прошлый `SyncToken`. |
| **T-05** | **Одновременное изменение события** | Между синхронизациями событие изменено и в портале, и во внешнем календаре (или при `PUT`/`PATCH` получен `412 Precondition Failed`). | Срабатывает 3-way diff; при `external_wins_with_backup` обновляется портал и создаётся запись `IntegrationConflicts` с полной `InternalSnapshotJson` для отката; при `manual` маппинг ставится в `conflict`. |
| **T-06** | **Недоступность стороннего сервиса** | Внешний хост возвращает `503` или timeout (в т.ч. режим без интернета). | Портал (`/schedule`, `/login`, ИИ) полностью работает. После 3 неудач подключение переходит в `degraded`, задача в backoff/DLQ без потери данных. |
| **T-07** | **Частично выполненная синхронизация** | Календарь из 3 страниц (по 2500 событий): 1-я и 2-я успешны, на 3-й странице `503`. | Прогресс 1–2 страниц сохранён в `ExternalEntityMappings` и `PaginationCheckpointJson`, `SyncToken` ещё не перезаписан. При повторе воркер стартует с `pageToken` 3-й страницы. |
| **T-08** | **Повторный запуск / падение воркера** | Прервать процесс воркера посередине задачи (`Status = running`, `LockedUntil` истёк). | После рестарта sweep возвращает задачу в `retry_scheduled`, снимает устаревший lease и успешно завершает синхронизацию без дублирования событий. |
| **T-09** | **События с разными часовыми поясами** | События в `Europe/Moscow`, `America/New_York`, `UTC` и floating time. | Корректное преобразование моментов времени и сохранение `IanaTimeZone` без сдвига дат на границах суток. |
| **T-10** | **Переходы на летнее и зимнее время (DST)** | Еженедельный `RRULE` в `Europe/Berlin` через последнее воскресенье марта и октября. | Локальное время начала/окончания (напр. `10:00`) сохраняется после перевода часов; при невалидном «весеннем» часе применяется детерминированный сдвиг. |
| **T-11** | **Recurring events и exceptions** | Мастер `RRULE` + перенесённый 1 день (`RECURRENCE-ID` / override) + удалённый 1 день (`EXDATE` / `status=cancelled`). | В портал импортируется мастер и корректные исключения; в CalDAV обновление 1 дня меняет `<uid>.ics`, сохраняя мастер и другие overrides. |
| **T-12** | **Отключение интеграции во время синхронизации** | Запустить долгую синхронизацию, одновременно вызвать `POST /disconnect` (`purge_imported`). | Воркер прерывает запись по проверке `Status != connected`, `IntegrationCredentials` физически удалены, токен отозван, все импортированные события удалены. |
| **T-13** | **Изоляция данных пользователей (IDOR / AAD)** | Пользователь Б запрашивает GET/PUT/DELETE/sync по `connectionId` пользователя А; тест попытки расшифровать чужой blob с подменённым `ConnectionId`. | HTTP `404 not_found` для всех чужих идентификаторов; `AuthenticationTagMismatchException` при подмене AAD. |
| **T-14** | **Запрет копирования между аккаунтами** | У пользователя подключены Google A и Apple B. Изменение в Google A в режиме `bidirectional` с личным календарём. | Изменения не перетекают в Apple B и не затрагивают `university_lesson_readonly`; университетское расписание разрешено только в `export_only`. |

---

## 3. Критерии приёмки тестового покрытия по слоям

- **Unit + Contract:** ≥ 90% покрытие кода домена `CalendarDataMapper`, `ConflictResolutionEngine`, `SyncLoopGuard`, `AesGcmCredentialProtector` и трансляторов ошибок Google/Apple.
- **Integration:** 100% прохождение тестов миграций на чистом PostgreSQL 17, конкурентности (10 параллельных потоков refresh/claim) и SSRF/XXE-тестов (пробы `127.0.0.1`, `169.254.169.254`, `<!ENTITY>`).
- **E2E UI:** прогон в Playwright всех пользовательских состояний (`Not connected` → `Connected` → `Syncing` → `Paused` → `Reauthorization required` → `Disconnected`) на **RU и EN** в Light и Dark темах без нарушений accessibility (`axe` / role queries).
