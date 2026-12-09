# 09. Домен календаря (Calendar Domain & Normalization)

---

## 1. Унифицированная модель `UnifiedCalendarEvent`

Модель проектируется так, чтобы быть полностью совместимой:
1. с контрактом расписания портала [docs/api-schema.md](../api-schema.md) (`id`, `title`, `startsAt`, `endsAt`, `room`, время в ISO 8601 со смещением, полуоткрытый интервал `[start, end)`);
2. с личным планировщиком и учебным планом ([0016](../decisions/0016-overview-study-plan.md), [0021](../decisions/0021-offline-portal-workflows.md), ссылки на видеовстречи);
3. с Google Calendar API v3 и RFC 5545 (iCalendar / CalDAV).

```csharp
public sealed record UnifiedCalendarEvent(
    string? InternalEntityId,
    string? ExternalEventId,
    string? ExternalETag,
    string Title,
    string? Description,
    string? Location,
    EventTimeSpec Time,
    UnifiedEventStatus Status,
    UnifiedTransparency Transparency,
    UnifiedVisibility Visibility,
    EventParticipant? Organizer,
    IReadOnlyList<EventParticipant> Attendees,
    IReadOnlyList<EventReminder> Reminders,
    RecurrenceSpec? Recurrence,
    string? RecurringMasterExternalId,
    EventTimeSpec? OriginalOccurrenceStart,
    Uri? ConferenceLink,
    string SourceProviderKey,
    IReadOnlyDictionary<string, string> ExtensionProperties);

public sealed record EventTimeSpec(
    bool IsAllDay,
    DateOnly? StartDate,
    DateOnly? EndDateExclusive,
    DateTimeOffset? StartDateTime,
    DateTimeOffset? EndDateTime,
    string? IanaTimeZone,
    bool IsFloatingTime);
```

---

## 2. Часовые пояса, DST, Floating Time и All-Day события

| Случай | Правило нормализации и хранения | Обработка в Google и Apple |
| --- | --- | --- |
| **Событие с явной IANA-таймзоной** (напр. `Europe/Moscow`) | Храним точный `DateTimeOffset` начала/конца **и** строку IANA (`IanaTimeZone`). Переводим Windows TZID (если встретится в будущем Outlook или импорте) в IANA через CLDR/TZDB (`TimeZoneInfo` в .NET 10 на Linux/macOS использует IANA нативно). | • **Google:** `{dateTime: "2026-12-10T10:00:00+03:00", timeZone: "Europe/Moscow"}` (IANA обязательна для корректного раскрытия `RRULE` при DST!).<br>• **Apple CalDAV:** `DTSTART;TZID=Europe/Moscow:20261210T100000` + полный блок `BEGIN:VTIMEZONE` для переносимости. |
| **Переходы на летнее/зимнее время (DST)** | Мастер-событие `RRULE` всегда хранится с настенным временем в своей IANA-таймзоне (`10:00 Europe/Berlin`), а не как фиксированный UTC instant: тогда пара/встреча остаётся в `10:00` по местному времени и до, и после перевода часов. Несуществующее время в «весеннюю дыру» сдвигается вперёд по правилам RFC 5545 / IANA; неоднозначное «осеннее» выбирает первое наступление. | Обязательная передача `timeZone` в Google и `TZID` в CalDAV на мастер-событии. |
| **Floating Time** (`DTSTART:20261210T100000` без `Z` и без `TZID`) | Фиксируется `IsFloatingTime = true`, `IanaTimeZone = null`; при привязке к календарю интерпретируется в таймзоне целевого календаря пользователя (fallback — `Europe/Moscow` из портала). | В Google нет истинного floating time — при экспорте подставляется IANA TZ целевого Google-календаря. |
| **All-Day события** (`VALUE=DATE`) | `IsAllDay = true`, `StartDate` и **исключающая** `EndDateExclusive` (для однодневного события 10 декабря: `StartDate = 2026-12-10`, `EndDateExclusive = 2026-12-11`). **Запрещено** переводить all-day в UTC-таймштампы (иначе из-за смещения `+03:00` событие сдвинется на предыдущий день `21:00Z`). | • **Google:** `start.date = "2026-12-10"`, `end.date = "2026-12-11"`.<br>• **Apple CalDAV:** `DTSTART;VALUE=DATE:20261210`, `DTEND;VALUE=DATE:20261211`. |
| **Нулевая длительность** (`start == end`) | Допустимо для напоминаний/дедлайнов (если не противоречит правилам целевого сервиса); при конфликте минимальной длительности на экспорте провайдеру выставляется 15 мин с пометкой в метаданных. | — |

---

## 3. Повторяющиеся события (`RRULE`), исключения и отмены

### 3.1 Модель хранения и синхронизации серий
В отличие от «развёртывания» повторов (`singleEvents=true`), которое уничтожает правило и создаёт сотни лишних записей, Integration Platform синхронизирует **мастер-серию + исключения**:

1. **Мастер-событие:** хранит `RecurrenceSpec` (`RRuleLines`, `ExDates`, `RDates`).
   - В **Google** мастер возвращается при `singleEvents=false` с массивом `recurrence[]`; отдельные перенесённые или отменённые экземпляры приходят как **отдельные** объекты с полем `recurringEventId` и `originalStartTime` (либо `status: "cancelled"` для удалённого вхождения).
   - В **Apple CalDAV** мастер-`VEVENT` и **все** его исключения (`VEVENT` с тем же `UID` и свойством `RECURRENCE-ID`) **упакованы в один общий файл `<uid>.ics`**!
2. **Адаптерное преобразование исключений:**
   - `AppleCalDavProvider` при чтении `<uid>.ics` с 1 мастером и `K` overrides разбивает его на 1 мастер `UnifiedCalendarEvent` и `K` дочерних объектов (со стабильным синтетическим ключом `<uid>::<recurrenceIdUtc>` для `ExternalEntityMappings`); при записи модифицирует весь `<uid>.ics` целиком с `If-Match`.
   - `GoogleCalendarProvider` маппит каждый override напрямую на его `event.id` (`recurringEventId` указывает на мастер).
3. **Сценарий «Это и все последующие события»:** Моделируется как ограничение `UNTIL` у старого мастера (ровно перед датой разрыва) + создание нового мастера с новым `UID` и обновлёнными параметрами, начиная с даты разрыва.
4. **Защита от дефектных данных:** На основе опыта `backend/telegram_bot/src/schedule_bot/calendar_source.py` (в `origin/main`) нормализатор ICS умеет исправлять распространённую аномалию `RRULE UNTIL=YYYYMMDD` (date без времени), когда `DTSTART` задан в UTC (`...Z`), приводя `UNTIL` к концу дня в таймзоне события в UTC.

---

## 4. Сохранение неподдерживаемых полей (Lossless Round-Trip)

Внешние события часто содержат поля, отсутствующие в доменной модели портала: вложения Google Drive (`attachments`), сложные объекты видеоконференций (`conferenceData` Google Meet / Zoom), свойства цветов событий (`colorId`), Apple `X-APPLE-STRUCTURED-LOCATION`, нестандартные `X-*` поля RFC 5545.

**Правило нулевой потери данных:**
1. При импорте из провайдера адаптер сохраняет сериализованный оригинал провайдер-специфичных полей (JSON или отфильтрованные неизвестные свойства VEVENT) в `ExternalEntityMappings.PreservedProviderRawData` (сжато GZip).
2. При обратном обновлении события из портала (`UpdateEventAsync`):
   - **Google:** используется `PATCH` вместо `PUT`, передаются только изменённые канонические поля (`summary`, `description`, `location`, `start`, `end`, `recurrence`, `status`, `transparency`, `visibility`, `reminders`), что на стороне Google **автоматически оставляет нетронутыми** `conferenceData`, `attachments`, `colorId` и чужие `extendedProperties`.
   - **Apple CalDAV:** так как `PUT` перезаписывает весь `.ics`-файл, `AppleCalDavProvider` читает сохранённый AST из `PreservedProviderRawData` (или свежий `.ics` при его наличии), точечно обновляет канонические свойства (`SUMMARY`, `DTSTART`, `DTEND`, `LOCATION`, `DESCRIPTION`, `RRULE`, `VALARM`) и сериализует файл обратно, сохраняя все `X-APPLE-*` и прочие свойства нетронутыми.

---

## 5. Предотвращение нежелательных приглашений и уведомлений участникам

> [!CAUTION]
> Массовая или случайная отправка email-приглашений преподавателям и сокурсникам при фоновой синхронизации расписания является критическим инцидентом приватности и антиспам-риском (включая блокировку аккаунта Google ошибкой `calendarUsageLimitsExceeded`).

| Провайдер | Механизм защиты (включён по умолчанию `SuppressAttendeeNotifications = true`) |
| --- | --- |
| **Google Calendar API** | Во **все** вызовы `events.insert`, `events.patch`, `events.update`, `events.delete` обязательно подставляется query-параметр **`sendUpdates=none`**. Кроме того, при экспорте университетского расписания (`university_lesson_readonly`) и личных блоков список `attendees` **не записывается** во внешний календарь (ФИО преподавателя указывается в `description`). |
| **Apple iCloud CalDAV** | Поскольку iCloud рассылает iTIP-приглашения при появлении `ATTENDEE` и поведение `SCHEDULE-AGENT=NONE` (RFC 6638) не подтверждено документацией Apple (`SPIKE-02`), `AppleCalDavProvider` **опускает свойства `ATTENDEE` и `ORGANIZER`** при создании/обновлении событий в iCloud (помещая участников при необходимости в текстовое описание). |
| **Импортированные встречи с чужими организаторами** | Если во внешнем календаре событие создано другим человеком (`organizer.self == false`), по умолчанию в режиме `bidirectional` разрешено синхронизировать только личный статус/напоминания, либо локальное редактирование полей времени/названия такого события блокируется от отправки обратно организатору во избежание конфликтов прав и писем. |
