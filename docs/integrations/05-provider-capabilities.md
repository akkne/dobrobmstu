# 05. Матрица возможностей провайдеров (Provider Capability Matrix)

> Дата сверки спецификаций: **2026-12-09**. Все ограничения и протоколы подтверждены официальной документацией, указанной в разделе 4; неподтверждённые на реальном аккаунте детали явно помечены ссылкой на соответствующий `SPIKE`.

---

## 1. Сводная матрица возможностей

| Возможность / Критерий | Google Calendar API v3 (MVP) | Apple iCloud Calendar via CalDAV (MVP) | Portal Private ICS Export / External ICS Pull | Microsoft Outlook / M365 Graph API (Фаза 2) | Generic CalDAV: Яндекс / Nextcloud / Fastmail (Фаза 2) |
| --- | --- | --- | --- | --- | --- |
| **Категория / Статус** | `calendar` · MVP | `calendar` · MVP | `calendar` · Prod Readiness / Фаза 2 | `calendar` · Фаза 2 | `calendar` · Фаза 2 |
| **Транспорт / Протокол** | HTTPS REST + JSON | HTTPS WebDAV / CalDAV (XML + iCalendar RFC 5545) | HTTPS GET + iCalendar (RFC 5545) | HTTPS REST + OData JSON | HTTPS WebDAV / CalDAV (XML + RFC 5545) |
| **Аутентификация** | OAuth 2.0 Authorization Code + **PKCE (`S256`)** | HTTPS Basic Auth: Apple ID email + **16-симв. App-Specific Password** | Экспорт: высокоэнтропийный URL-токен.<br>Импорт: без auth / Basic / Bearer | OAuth 2.0 + **PKCE (`S256`)** (Entra ID) | Basic / App-Password или OAuth Bearer |
| **Автоматическое обновление токенов** | Да (`refresh_token` через `oauth2.googleapis.com/token`) | Нет (пароль приложения бессрочный до ручного отзыва пользователем) | Не требуется / ротация URL-токена | Да (`refresh_token`, требует scope `offline_access`) | Зависит от способа входа |
| **Отзыв доступа через API** | Да (`POST oauth2.googleapis.com/revoke`) | Нет (удаление пароля из БД портала; отзыв в iCloud — вручную пользователем) | Да (немедленная инвалидация токена ленты) | Частично (`revokeSignInSessions` / удаление в БД) | Нет (удаление в БД портала) |
| **Список календарей** | Да (`calendarList.list`, пагинация, роли, цвета, TZ) | Да (`PROPFIND` `calendar-home-set` + `Depth: 1`, фильтрация по компоненту `VEVENT`) | Нет (одна лента = один календарь) | Да (`GET /me/calendars`) | Да (`PROPFIND` `calendar-home-set`) |
| **Создание / Обновление / Удаление событий** | Да (`POST`, `PATCH`, `DELETE`) | Да (`PUT <uid>.ics`, `DELETE <href>`) | Экспорт: только генерация.<br>Импорт: нет (Read-only) | Да (`POST`, `PATCH`, `DELETE`) | Да (`PUT`, `DELETE`) |
| **Инкрементальная синхронизация** | Да (`syncToken`, `showDeleted=true`; при истечении `410 Gone`) | Да (`CS:getctag` быстрый check + `REPORT DAV:sync-collection` RFC 6578; fallback `calendar-query`) | Нет (только HTTP `ETag` / `If-Modified-Since` на весь файл) | Да (`GET .../delta` + `@odata.deltaLink`; при истечении `410 Gone`) | Частично (`getctag` + `sync-collection` на современных серверах; иначе `calendar-query`) |
| **Push-уведомления (Webhooks)** | Да (`events.watch`, макс. TTL ~7 дней; обновление заменой канала + `channels.stop`) | **Нет** для сторонних серверов (использует проприетарный APNs) | Нет | Да (`POST /subscriptions`, макс. TTL **4230 мин**, продление через `PATCH`) | Как правило **нет** |
| **Пагинация** | Да (`nextPageToken`, `maxResults` ≤ 2500) | Батчинг `calendar-multiget` (по 50 `href`); опциональный `DAV:limit` | Нет (один `.ics` файл ≤ 5 MiB) | Да (`@odata.nextLink`, `$top` до 1000) | Батчинг `calendar-multiget` |
| **Optimistic Concurrency (ETag)** | Да (`etag` + `If-Match` → `412`) | Да (`DAV:getetag` + `If-Match` / `If-None-Match: *` → `412`; поведение на `PUT` проверить в `SPIKE-01`) | HTTP `ETag` на уровне всего файла | Да (`@odata.etag` + `If-Match` → `412`) | Да (`DAV:getetag` + `If-Match`) |
| **Повторяющиеся события (`RRULE`) и исключения** | Да (`recurrence[]`, `recurringEventId` + `originalStartTime`, отменённые инстансы со `status="cancelled"`) | Да (`RRULE`, `EXDATE`, `RDATE` и overrides с `RECURRENCE-ID` внутри одного `<uid>.ics`) | Да (чтение `VEVENT` + `RRULE`/`RECURRENCE-ID`) | Да (`recurrence` JSON-объект + `type: exception`/`occurrence`) | Да (RFC 5545 внутри `.ics`) |
| **Timezones, DST, All-day** | IANA TZ, RFC 3339, all-day `{date}` (exclusive end) | `VTIMEZONE` / TZID, `VALUE=DATE` (exclusive end), floating time | `VTIMEZONE` / TZID, `VALUE=DATE`, floating time | Windows/IANA TZ (`Prefer: outlook.timezone`), `isAllDay` | `VTIMEZONE` / TZID, `VALUE=DATE` |
| **Подавление писем участникам при синхронизации** | **Да, гарантировано**: параметр `sendUpdates=none` | **Да при исключении `ATTENDEE`**; поддержка `SCHEDULE-AGENT=NONE` не подтверждена (`SPIKE-02`) | Не применимо (нет гостей) | **Ограничено**: при изменении `attendees` от имени организатора Graph может отправлять обновления | Зависит от реализации сервера (безопаснее опускать `ATTENDEE`) |
| **Free / Busy запросы** | Да (`freebusy.query`) | Ограниченно (`CALDAV:free-busy-query`) | Нет | Да (`getSchedule`) | Опционально |
| **Скрытые метаданные приложения** | Да (`extendedProperties.private`, скрыто от других гостей) | Только кастомные X-свойства RFC 5545 (`X-BURMALSTU-*`, видны в сыром `.ics`) | Кастомные `X-BURMALSTU-*` при экспорте | Да (`singleValueExtendedProperties` / `extensions`) | Кастомные `X-BURMALSTU-*` |
| **Официальные лимиты (Rate Limits)** | ~10 000 QPM/проект, ~600 QPM/пользователь (обязателен `quotaUser`) | **Не опубликованы Apple** (`SPIKE-03` для эмпирической калибровки) | Лимит на частоту HTTP-опроса задаётся порталом | ~10 000 req / 10 мин per app per mailbox (`429` + `Retry-After`) | Зависит от провайдера (Яндекс/Nextcloud) |
| **Требования верификации приложения** | **Google OAuth Verification** (Sensitive scopes; без CASA Tier 2/3, если не запрашиваются Gmail/Drive). В статусе Testing refresh-токен живёт 7 дней. | Не требуется регистрация приложения у Apple; пользователь сам генерирует App-Specific Password при включённой 2FA. | Не требуется | Регистрация App в Microsoft Entra ID (Publisher Verification для multi-tenant). | Регистрация OAuth (для Яндекса) или без регистрации (Basic). |
| **Стоимость API** | Бесплатно (\$0) | Бесплатно (\$0) | Бесплатно (\$0) | Бесплатно (\$0) | Бесплатно (\$0) |

---

## 2. По-полевая матрица маппинга (Read / Write / Sync)

Обозначения: **R** — чтение, **W** — запись/обновление, **RO-meta** — только метаданные (без синхронизации в обе стороны), **—** — не поддерживается / намеренно не пишется.

| Поле `UnifiedCalendarEvent` | Google Calendar API v3 | Apple iCloud CalDAV | Portal ICS Export | Комментарий по сопоставлению |
| --- | --- | --- | --- | --- |
| `Title` (`Summary`) | **R / W** (`summary`) | **R / W** (`SUMMARY`) | **W** (`SUMMARY`) | Обязательное поле (при пустом заголовке во внешнем источнике подставляется локализованная заглушка в UI, без перезаписи пустого поля обратно). |
| `Description` | **R / W** (`description`) | **R / W** (`DESCRIPTION`) | **W** (`DESCRIPTION`) | В Google возможен HTML-контент; при чтении из Google в портал выполняется безопасная очистка/нормализация текста с сохранением оригинала в `PreservedProviderRawData`. |
| `Start` / `End` / `TimeZone` | **R / W** (`start.dateTime`, `start.timeZone`) | **R / W** (`DTSTART;TZID=...`, `DTEND`) | **W** (`DTSTART;TZID=...`) | Всегда сохраняется IANA TZ (при необходимости маппится из/в `VTIMEZONE`). |
| `IsAllDay` (`LocalDate`) | **R / W** (`start.date`, `end.date`) | **R / W** (`VALUE=DATE`) | **W** (`VALUE=DATE`) | Конечная дата в обоих провайдерах **исключающая** (`end_date = last_day + 1`). |
| `Location` | **R / W** (`location`) | **R / W** (`LOCATION`) | **W** (`LOCATION`) | Для пар МГТУ передаёт корпус и аудиторию (`A1 ГУК, 422т`). |
| `Status` (`confirmed`/`tentative`/`cancelled`) | **R / W** (`status`) | **R / W** (`STATUS`) | **W** (`STATUS`) | Статус `cancelled` на импорте обрабатывается как tombstone (или отмена одного occurrence). |
| `Transparency` (`opaque`/`transparent`) | **R / W** (`transparency`) | **R / W** (`TRANSP`) | **W** (`TRANSP`) | `opaque` = занят, `transparent` = свободен. |
| `Visibility` (`default`/`public`/`private`) | **R / W** (`visibility`) | **R / W** (`CLASS`) | — | Маппинг: `private` ↔ `CONFIDENTIAL`/`PRIVATE`, `public` ↔ `PUBLIC`. |
| `Organizer` & `Attendees` | **R** (`organizer`, `attendees[]`); **W только с `sendUpdates=none`** (отключено для личных копий по умолчанию) | **R** (`ORGANIZER`, `ATTENDEE`); **W отключено по умолчанию** (во избежание спам-писем iCloud, `SPIKE-02`) | — (преподаватель пишется в `DESCRIPTION`) | Критическое правило предотвращения нежелательных приглашений ([09-calendar-domain.md](09-calendar-domain.md)). |
| `Reminders` | **R / W** (`reminders.overrides[]`, `popup`/`email`) | **R / W** (`VALARM` с `ACTION:DISPLAY`) | Опционально (`VALARM`) | При синхронизации из портала ставится default `popup` или настройки пользователя; `email`-алармы не создаются автоматически. |
| `Recurrence` (`RRULE`, `EXDATE`, `RDATE`) | **R / W** (`recurrence[]`) | **R / W** (`RRULE`, `EXDATE`, `RDATE` в master `VEVENT`) | **W** (`RRULE`, `EXDATE`) | Нормализация невалидных iCalendar `UNTIL` (как в LKS МГТУ). |
| `RecurrenceExceptions` | **R / W** (отдельные event-ресурсы с `recurringEventId` + `originalStartTime`) | **R / W** (дочерние `VEVENT` с `RECURRENCE-ID` в том же `<uid>.ics`) | **W** (`RECURRENCE-ID` в том же `.ics`) | Различие модели хранения инкапсулируется внутри провайдеров. |
| `ConferenceLink` | **R** (`hangoutLink` / `conferenceData`) | **R** (`X-APPLE-STRUCTURED-LOCATION` / `URL` / `CONFERENCE`) | **W** (`URL`) | Ссылки видеовстреч из `ADR 0043` / модуля звонков сохраняются без потери `conferenceData` Google. |
| `ExternalETag` / `Revision` | **RO-meta** (`etag`) | **RO-meta** (`DAV:getetag`) | **RO-meta** (HTTP `ETag`) | Используется исключительно для оптимистичных блокировок (`If-Match`) и 3-way conflict detection. |
| `BurmalstuSyncMetadata` | **R / W** (`extendedProperties.private`) | **R / W** (`X-BURMALSTU-ID`, `X-BURMALSTU-HASH`, `X-BURMALSTU-SRC`) | **W** (`X-BURMALSTU-ID`) | Скрыто от гостей в Google; в CalDAV минимизировано и не содержит ПДн. |

---

## 3. Capability Registry: машинные флаги провайдеров

Для программного опроса возможностей в `ICapabilityRegistry` ([04-provider-architecture.md](04-provider-architecture.md)) каждый адаптер публикует декларативный набор флагов `ProviderCapability`:

```text
GoogleCalendar:
  [OAuth2Pkce, RefreshableToken, RevocableToken, CalendarList, CalendarRead,
   CalendarWrite, IncrementalSyncToken, WebhookPush, FreeBusyQuery,
   AttendeeSilentUpdate, PrivateExtendedProperties, ConditionalETag]

AppleICloudCalDav:
  [AppSpecificPasswordAuth, CalendarList, CalendarRead, CalendarWrite,
   IncrementalSyncToken, CollectionTagPolling, ConditionalETag,
   LosslessIcalendarRoundtrip]
   // НЕТ: WebhookPush, OAuth2Pkce, RefreshableToken, RevocableToken, AttendeeSilentUpdate

PortalIcsExport:
  [TokenizedFeedUrl, CalendarReadOnlyFeed]

MicrosoftOutlookGraph (Phase 2):
  [OAuth2Pkce, RefreshableToken, RevocableToken, CalendarList, CalendarRead,
   CalendarWrite, IncrementalSyncToken, WebhookPush, FreeBusyQuery,
   PrivateExtendedProperties, ConditionalETag]
```

UI и `SynchronizationEngine` опираются исключительно на эти флаги:
- Если отсутствует `WebhookPush`, движок автоматически активирует адаптивный интервальный polling в `PeriodicSyncSchedulerWorker`.
- Если отсутствует `AttendeeSilentUpdate`, `CalendarDataMapper` по умолчанию отбрасывает массив `Attendees` при экспорте во внешний календарь (перенося их в текстовую сводку `Description` только при явном согласии пользователя).
- Если отсутствует `CalendarWrite` (или `AccessRole` календаря равен `reader` / `free_busy`), UI автоматически блокирует выбор режимов `export_only` и `bidirectional`.

---

## 4. Официальные источники

1. Google Calendar API v3 Overview & Reference: https://developers.google.com/workspace/calendar/api/v3/reference
2. Google Calendar API Scopes & Auth: https://developers.google.com/workspace/calendar/api/auth
3. Google Calendar Incremental Sync (`syncToken` / `410 Gone`): https://developers.google.com/workspace/calendar/api/guides/sync
4. Google Calendar Push Notifications (`events.watch`): https://developers.google.com/workspace/calendar/api/guides/push
5. Google Calendar Quotas & `quotaUser`: https://developers.google.com/workspace/calendar/api/guides/quota
6. Google OAuth 2.0 Web Server Flow & Token Expiration: https://developers.google.com/identity/protocols/oauth2/web-server
7. Google OAuth App Verification & CASA FAQ: https://support.google.com/cloud/answer/13463073
8. Apple Support — Using app-specific passwords: https://support.apple.com/en-us/102654
9. Apple Developer — Sign in with Apple REST API (Identity-only scope): https://developer.apple.com/documentation/signinwithapplerestapi
10. Apple Developer — EventKit (On-device native framework): https://developer.apple.com/documentation/eventkit
11. RFC 4791 — Calendaring Extensions to WebDAV (CalDAV): https://datatracker.ietf.org/doc/html/rfc4791
12. RFC 6578 — Collection Synchronization for WebDAV (`sync-collection`): https://datatracker.ietf.org/doc/html/rfc6578
13. RFC 5545 — Internet Calendaring and Scheduling Core Object Specification (iCalendar): https://datatracker.ietf.org/doc/html/rfc5545
14. RFC 6638 — Scheduling Extensions to CalDAV (`SCHEDULE-AGENT`): https://datatracker.ietf.org/doc/html/rfc6638
15. Microsoft Graph Calendar API, Delta Query & Subscriptions: https://learn.microsoft.com/en-us/graph/api/resources/calendar
