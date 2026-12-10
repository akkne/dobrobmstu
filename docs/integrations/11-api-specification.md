# 11. Спецификация внешнего HTTP API (`/api/v1/integrations`)

---

## 1. Общие правила и соответствие стандарту портала

Контракт полностью соблюдает [docs/api-schema.md](../api-schema.md) и [backend/sso/docs/api-schema.md](../../backend/sso/docs/api-schema.md):
- **Базовый префикс через API Gateway (YARP):** `/api/v1/integrations`.
- **Формат:** UTF-8 JSON, поля `lowerCamelCase`, даты ISO 8601 со смещением (`2026-12-10T10:00:00+03:00` или `Z`), пагинация `{items, nextCursor}` с `cursor` и `limit` (1–100, default 50).
- **Аутентификация:** `Authorization: Bearer <accessToken>` или cookie `__Host-sso`. Все запросы (кроме `/oauth/*/callback` с привязкой cookie + state и `/webhooks/*` с проверкой подписи провайдера) проверяют активную сессию через SSO `GET /api/v1/users/me`.
- **Авторизация и изоляция:** доступ только к записям, где `OwnerAccountId == caller.AccountId`. Чужой UUID даёт `404 not_found`.
- **Безопасность заголовков:** все ответы используют `Cache-Control: no-store`. Заголовок `Accept-Language: en|ru` управляет языком поля `message` в ошибках.
- **Идемпотентность:** мутирующие команды создания/запуска принимают заголовок `Idempotency-Key` (совпадение ключа + тела в области пользователя возвращает исходный ответ; иное тело с тем же ключом → `409 idempotency_conflict`).

### Маршрут YARP (`backend/api_gateway/src/appsettings.json`)
```json
"integrations": {
  "ClusterId": "integrations",
  "Match": { "Path": "/api/v1/integrations/{**rest}" }
}
```

---

## 2. Сводная таблица операций (17 endpoint'ов)

| № | Метод и путь | Доступ | Назначение и идемпотентность |
| --- | --- | --- | --- |
| 1 | `GET /api/v1/integrations/providers` | Вошедший пользователь | Список доступных провайдеров и их capabilities |
| 2 | `GET /api/v1/integrations/connections` | Вошедший пользователь | Список подключённых аккаунтов текущего пользователя |
| 3 | `POST /api/v1/integrations/connections/{providerKey}/init` | Вошедший пользователь | Инициализация подключения (`Idempotency-Key`) |
| 4 | `GET /api/v1/integrations/oauth/{providerKey}/callback` | Браузер с сессией + `__Host-burmalstu-oauth` | Завершение OAuth 2.0 + PKCE и редирект в UI |
| 5 | `GET /api/v1/integrations/connections/{connectionId}` | Владелец | Детальный статус подключения, предупреждения, webhook |
| 6 | `POST /api/v1/integrations/connections/{connectionId}/reconnect` | Владелец | Повторная авторизация / смена пароля приложения с сохранением маппингов |
| 7 | `POST /api/v1/integrations/connections/{connectionId}/pause` | Владелец | Приостановка фоновой и исходящей синхронизации |
| 8 | `POST /api/v1/integrations/connections/{connectionId}/resume` | Владелец | Возобновление и постановка инкрементальной проверки |
| 9 | `POST /api/v1/integrations/connections/{connectionId}/disconnect` | Владелец | Отключение аккаунта (`keep_detached` / `purge_imported`) |
| 10 | `DELETE /api/v1/integrations/connections/{connectionId}/data` | Владелец | Полное удаление данных, истории и импортированных событий (GDPR) |
| 11 | `GET /api/v1/integrations/connections/{connectionId}/calendars` | Владелец | Список календарей подключения (`?refresh=true`) |
| 12 | `PUT /api/v1/integrations/connections/{connectionId}/calendars/{externalResourceId}/sync-config` | Владелец | Создание/изменение настроек синхронизации календаря (`revision`) |
| 13 | `POST /api/v1/integrations/sync-configs/{syncConfigId}/sync` | Владелец | Запуск ручной синхронизации (`Idempotency-Key`, `202 Accepted`) |
| 14 | `GET /api/v1/integrations/jobs/{jobId}` | Владелец | Статус задачи синхронизации и счётчики прогресса |
| 15 | `GET /api/v1/integrations/connections/{connectionId}/history` | Владелец | Курсорная история операций и ошибок |
| 16 | `GET /api/v1/integrations/conflicts` и `POST /api/v1/integrations/conflicts/{conflictId}/resolve` | Владелец | Просмотр и разрешение/откат конфликтов |
| 17 | `POST /api/v1/integrations/webhooks/{providerKey}` | Внешний провайдер (signed) | Приём push-уведомлений (`202 Accepted` ≤ 200 мс) |

---

## 3. Детальные контракты ключевых запросов и ответов

### 3.1 `GET /api/v1/integrations/providers`
**Ответ `200 OK`:**
```json
{
  "items": [
    {
      "providerKey": "google_calendar",
      "category": "calendar",
      "authKind": "oauth2_pkce",
      "displayName": "Google Calendar",
      "capabilities": ["calendarList", "calendarRead", "calendarWrite", "incrementalSyncToken", "webhookPush", "attendeeSilentUpdate"],
      "supportedDirections": ["import_only", "export_only", "bidirectional"],
      "isEnabled": true
    },
    {
      "providerKey": "apple_icloud",
      "category": "calendar",
      "authKind": "app_specific_password",
      "displayName": "Apple iCloud Calendar",
      "capabilities": ["calendarList", "calendarRead", "calendarWrite", "incrementalSyncToken", "collectionTagPolling"],
      "supportedDirections": ["import_only", "export_only", "bidirectional"],
      "isEnabled": true
    }
  ]
}
```

### 3.2 `POST /api/v1/integrations/connections/{providerKey}/init`

**Вариант А — Google Calendar (OAuth 2.0 + PKCE):**
- Запрос:
```json
{
  "requestedDirection": "bidirectional",
  "redirectPath": "/settings/integrations"
}
```
- Валидация: `redirectPath` обязан быть относительным путём портала (начинаться с `/`, не `//`), иначе `400 invalid_input`.
- Ответ `200 OK` (+ `Set-Cookie: __Host-burmalstu-oauth=...; HttpOnly; Secure; SameSite=Lax; Path=/`):
```json
{
  "flow": "oauth_redirect",
  "authorizationUrl": "https://accounts.google.com/o/oauth2/v2/auth?client_id=...&code_challenge=...&code_challenge_method=S256&state=...",
  "expiresAt": "2026-12-09T22:45:44+03:00"
}
```

**Вариант Б — Apple iCloud Calendar (App-Specific Password):**
- Запрос:
```json
{
  "email": "student@icloud.com",
  "appSpecificPassword": "abcd-efgh-ijkl-mnop",
  "accountLabel": "Личный iCloud"
}
```
- Валидация: `email` валидный, `appSpecificPassword` — 16 латинских букв (с дефисами или без); основной пароль Apple ID в тексте подсказок явно запрещён. Выполняется синхронный discovery handshake с `caldav.icloud.com` (таймаут 10 с).
- Ответ `201 Created`:
```json
{
  "flow": "direct_connected",
  "connection": {
    "id": "8e4f9b7c-1a2d-4c5e-8f90-1234567890ab",
    "providerKey": "apple_icloud",
    "category": "calendar",
    "externalAccountLabel": "student@icloud.com",
    "status": "connected",
    "calendarsDiscovered": 3,
    "createdAt": "2026-12-09T22:36:10+03:00"
  }
}
```
- Ошибка при неверном пароле приложения: `401 invalid_provider_credentials`. При недоступности Apple: `503 provider_unavailable`.

### 3.3 `GET /api/v1/integrations/connections/{connectionId}/calendars`
**Ответ `200 OK`:**
```json
{
  "items": [
    {
      "externalResourceId": "primary",
      "displayName": "Личный календарь",
      "timeZone": "Europe/Moscow",
      "accessRole": "owner",
      "isPrimary": true,
      "colorHex": "#0B74FF",
      "syncConfig": {
        "id": "2c8a1f30-7b1e-4e92-a301-111122223333",
        "isEnabled": true,
        "direction": "bidirectional",
        "internalTargetKind": "personal_calendar",
        "internalTargetId": "default",
        "conflictPolicy": "external_wins_with_backup",
        "autoSyncIntervalMinutes": 15,
        "revision": 2,
        "lastSuccessAt": "2026-12-09T22:30:00+03:00",
        "syncPhase": "idle"
      }
    }
  ]
}
```

### 3.4 `PUT /api/v1/integrations/connections/{connectionId}/calendars/{externalResourceId}/sync-config`
- Запрос:
```json
{
  "isEnabled": true,
  "direction": "export_only",
  "internalTargetKind": "group_schedule_export",
  "internalTargetId": "АК1-11/6",
  "conflictPolicy": "internal_wins",
  "autoSyncIntervalMinutes": 15,
  "suppressAttendeeNotifications": true,
  "expectedRevision": 2
}
```
- Валидация бизнес-правил:
  - Если `internalTargetKind == "group_schedule_export"`, то `direction` может быть **только** `export_only` (иначе `400 invalid_sync_direction`).
  - Если внешний ресурс имеет `accessRole == "reader"` или `"free_busy"`, то `export_only` и `bidirectional` отклоняются с `400 external_calendar_read_only`.
  - Несовпадение `expectedRevision` → `409 concurrent_update`.
- Ответ `200 OK` с обновлённым конфигом и `initialSyncJobId`.

### 3.5 `POST /api/v1/integrations/sync-configs/{syncConfigId}/sync`
- Запрос: `{"mode": "incremental"}` (`incremental` | `full_resync`), обязательный `Idempotency-Key`.
- Rate limit: не чаще 1 ручного запуска раз в **30 секунд** на `syncConfigId` (при превышении `429 rate_limited`).
- Ответ `202 Accepted`:
```json
{
  "jobId": "f10d9c8b-7a6e-4d5c-9b3a-222233334444",
  "status": "pending",
  "deduplicated": false
}
```

### 3.6 `POST /api/v1/integrations/connections/{connectionId}/disconnect`
- Запрос:
```json
{
  "dataPolicy": "keep_detached"
}
```
  Допустимые значения `dataPolicy`: `"keep_detached"` (сохранить импортированные события в портале) или `"purge_imported"` (удалить импортированные события этого подключения).
- Ответ `200 OK`: `{"id": "...", "status": "disconnecting", "cleanupJobId": "..."}`.

### 3.7 `POST /api/v1/integrations/conflicts/{conflictId}/resolve`
- Запрос: `{"resolution": "keep_internal"}` (`keep_internal` | `accept_external` | `dismiss`).
- Ответ `200 OK`: обновлённый статус конфликта и `syncJobId` применения решения.

---

## 4. Каталог ошибок API (RU / EN)

| HTTP | `code` | Сообщение RU (пример) | Сообщение EN (пример) |
| --- | --- | --- | --- |
| `400` | `invalid_input` | Проверьте поля запроса. | Check the request fields. |
| `400` | `invalid_oauth_state` | Сессия подключения устарела. Повторите попытку. | Connection session expired. Please try again. |
| `400` | `external_calendar_read_only` | Выбранный календарь доступен только для чтения. | The selected calendar is read-only. |
| `401` | `unauthorized` | Требуется вход. | Sign in again. |
| `401` | `invalid_provider_credentials` | Неверный Apple ID или пароль приложения. | Invalid Apple ID or app-specific password. |
| `403` | `forbidden` | Недостаточно прав. | Access denied. |
| `404` | `not_found` | Интеграция или ресурс не найден. | Integration or resource not found. |
| `409` | `connection_already_exists` | Этот внешний аккаунт уже подключён. | This external account is already connected. |
| `409` | `concurrent_update` | Настройки изменились. Обновите страницу и повторите. | Settings were updated elsewhere. Refresh and retry. |
| `409` | `idempotency_conflict` | Ключ идемпотентности использован с другими данными. | Idempotency key was already used with a different payload. |
| `429` | `rate_limited` | Слишком частые запросы синхронизации. Подождите немного. | Too many sync requests. Please wait a moment. |
| `503` | `provider_unavailable` | Внешний сервис временно недоступен. Данные портала сохранены. | External service is temporarily unavailable. Portal data is safe. |
