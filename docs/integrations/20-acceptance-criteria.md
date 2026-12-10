# 20. Критерии приёмки (Acceptance Criteria & Definition of Done)

Этот документ служит финальным чеклистом проверки готовности Integration Platform перед вводом в эксплуатацию. [Проверенные сценарии и открытые пункты](implementation-status.md).

---

## 1. Архитектура и границы системы
- [ ] Сервис размещён в `backend/integrations/` по [правилам микросервисов](../microservices/README.md) (`src/`, `docs/`, `tests/unit/`, `tests/integration/`) с собственной БД PostgreSQL 17.
- [ ] Поддерживаются режимы запуска `--mode=all`, `--mode=api`, `--mode=worker` из единого образа.
- [ ] Базовый путь портала (`/login`, `/schedule`, `/requests`, ИИ-помощник) полностью проходит при отключённом интернете и при сбоях Google/Apple.
- [ ] Добавление нового провайдера (в т.ч. `ITaskProvider` / `IMessagingProvider`) не требует изменения `SynchronizationEngine` и существующих адаптеров.

## 2. Безопасность и управление доступом
- [ ] Проверка сессии выполняется через `backend/sso` (`GET /api/v1/users/me`); чужие `connectionId`, `syncConfigId`, `jobId` и `conflictId` возвращают `404` / `403`.
- [ ] OAuth 2.0 использует PKCE (`S256`), одноразовый `IntegrationOAuthStates`, привязку к cookie `__Host-burmalstu-oauth` и минимальные Sensitive scopes (`calendarlist.readonly` + `events.readonly`/`events`).
- [ ] Apple iCloud подключается строго по App-Specific Password через `https://caldav.icloud.com`; основной пароль Apple Account нигде не запрашивается.
- [ ] Все секреты зашифрованы Envelope Encryption (AES-256-GCM с AAD-привязкой к владельцу); поддерживается ротация ключей `rotate-keys`.
- [ ] Конкурентный refresh токенов защищён распределённой арендой в БД (`RefreshLeaseOwner`).
- [ ] Присутствуют и протестированы защита от SSRF (блокировка loopback/private/link-local IP в `ConnectCallback`), защита от XXE (`DtdProcessing.Prohibit`), проверка подписи и replay-защита webhooks.
- [ ] Секреты, токены, пароли, тексты событий и email участников полностью исключены из логов и метрик.
- [ ] Отключение аккаунта немедленно удаляет `IntegrationCredentials`, отзывает OAuth-токен, останавливает webhooks и выполняет выбранную пользователем политику (`keep_detached` / `purge_imported`).

## 3. Синхронизация, календарный домен и конфликты
- [ ] Поддерживаются несколько аккаунтов одного провайдера и несколько календарей в аккаунте без смешения данных между аккаунтами.
- [ ] Учебное расписание вуза (`university_lesson_readonly`) защищено от обратного изменения и доступно только для `export_only`.
- [ ] Работают все 7 триггеров синхронизации (`Initial`, `Incremental`, `Scheduled`, `Manual`, `Webhook`, `FullResync`, `Recovery`).
- [ ] Реализована 3-уровневая защита от sync loops; повторное получение событий идемпотентно.
- [ ] Корректно обрабатываются IANA таймзоны, DST-переходы, floating time, all-day (`VALUE=DATE` exclusive end), `RRULE` и исключения (`RECURRENCE-ID`).
- [ ] Неподдерживаемые поля внешнего провайдера сохраняются в `PreservedProviderRawData` и не затираются при обновлении из портала.
- [ ] При автосинхронизации не отправляются email/push-приглашения участникам (`sendUpdates=none` в Google; отсутствие `ATTENDEE` в CalDAV до подтверждения `SPIKE-02`).
- [ ] Политика конфликтов по умолчанию (`external_wins_with_backup`) сохраняет резервную копию и позволяет восстановить её через UI.

## 4. API, Frontend (RU/EN) и эксплуатация
- [ ] Реализованы все 17 endpoint'ов `/api/v1/integrations/*` за YARP `api_gateway` с `Idempotency-Key` и ошибками в формате `{code, message, requestId}`.
- [ ] UI `Settings -> Integrations` соответствует дизайн-системе Burmalstu ([DESIGN.md](../../DESIGN.md)), поддерживает Light/Dark темы, все 9 состояний, онбординг Apple, управление с клавиатуры и полностью переведён на RU и EN.
- [ ] Фоновые очереди используют `SKIP LOCKED`, `DeduplicationKey`, exponential backoff with jitter, DLQ, автопродление webhooks за 24 ч и резервный polling раз в 6 ч.
- [ ] Настроены `/health/live`, `/health/ready`, Prometheus/OTel метрики, алерты и проверены все 14 тестовых сценариев из [15-testing-strategy.md](15-testing-strategy.md).
