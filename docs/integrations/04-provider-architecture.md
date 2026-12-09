# 04. Архитектура провайдеров (Provider Architecture)

---

## 1. Принципы проектирования провайдеров

1. **Capability-Based Architecture (Interface Segregation):** Базовый контракт `IIntegrationProvider` содержит только метаданные и проверку состояния. Ни один провайдер не принуждается реализовывать неподдерживаемые методы (например, Apple iCloud не реализует `IOAuth2InteractiveProvider` и `IWebhookCapableProvider`, а ICS-подписка не реализует `ICalendarWriteProvider`).
2. **Plug-and-Play расширяемость:** Добавление нового провайдера требует создания отдельного пространства имён в `Infrastructure/Providers/<Name>/`, регистрации в `ServiceRegistration.cs` и составления контракта `<Provider>.api.md`. Ядро `SynchronizationEngine`, `ConnectionManager` и код других провайдеров не изменяются.
3. **Изоляция протоколов:** Детали HTTP, OAuth, JSON Google, XML WebDAV и RFC 5545 никогда не просачиваются за пределы адаптера.
4. **Неделимая трансляция ошибок:** Любое исключение транспорта или API провайдера преобразуется внутри адаптера в стандартизированный `IntegrationProviderException` с классификацией повторяемости.

---

## 2. Иерархия контрактов

```mermaid
classDiagram
    class IIntegrationProvider {
        <<interface>>
        +ProviderDescriptor Descriptor
        +ProviderCapabilities Capabilities
        +CheckHealthAsync(credentials, ct) Task~ProviderHealthResult~
    }

    class IOAuth2InteractiveProvider {
        <<interface>>
        +BuildAuthorizationUrl(request) Uri
        +ExchangeCodeAsync(code, pkceVerifier, redirectUri, ct) Task~ProviderAuthResult~
    }

    class ICredentialInteractiveProvider {
        <<interface>>
        +AuthenticateAndDiscoverAsync(input, ct) Task~ProviderAuthResult~
    }

    class IRefreshableCredentialProvider {
        <<interface>>
        +RefreshAsync(credentials, ct) Task~ProviderTokenRefreshResult~
    }

    class IRevocableCredentialProvider {
        <<interface>>
        +RevokeAsync(credentials, ct) Task
    }

    class ICalendarListProvider {
        <<interface>>
        +ListCalendarsAsync(credentials, pageToken, ct) Task~CalendarListPage~
    }

    class ICalendarReadProvider {
        <<interface>>
        +ListEventsWindowAsync(credentials, calendarId, window, pageToken, ct) Task~CalendarEventsPage~
        +GetEventAsync(credentials, calendarId, externalEventId, ct) Task~ExternalCalendarEvent?~
    }

    class ICalendarIncrementalSyncProvider {
        <<interface>>
        +SyncIncrementalAsync(credentials, calendarId, syncCursor, pageToken, ct) Task~CalendarDeltaPage~
    }

    class ICalendarWriteProvider {
        <<interface>>
        +CreateEventAsync(credentials, calendarId, eventData, options, ct) Task~ExternalWriteResult~
        +UpdateEventAsync(credentials, calendarId, eventData, expectedETag, options, ct) Task~ExternalWriteResult~
        +DeleteEventAsync(credentials, calendarId, externalEventId, expectedETag, options, ct) Task
    }

    class IWebhookCapableProvider {
        <<interface>>
        +SubscribeCalendarAsync(credentials, calendarId, callbackUrl, verifierToken, ct) Task~WebhookSubscriptionResult~
        +UnsubscribeAsync(credentials, channelId, resourceId, ct) Task
        +ParseIncomingWebhook(request) WebhookNotificationParseResult
    }

    class ITaskProvider {
        <<interface>>
        +ListTaskListsAsync(...)
        +SyncTasksAsync(...)
    }

    class IMessagingProvider {
        <<interface>>
        +ListChannelsAsync(...)
        +PostMessageAsync(...)
    }

    IIntegrationProvider <|-- IOAuth2InteractiveProvider
    IIntegrationProvider <|-- ICredentialInteractiveProvider
    IIntegrationProvider <|-- IRefreshableCredentialProvider
    IIntegrationProvider <|-- IRevocableCredentialProvider
    IIntegrationProvider <|-- ICalendarListProvider
    IIntegrationProvider <|-- ICalendarReadProvider
    IIntegrationProvider <|-- ICalendarIncrementalSyncProvider
    IIntegrationProvider <|-- ICalendarWriteProvider
    IIntegrationProvider <|-- IWebhookCapableProvider
    IIntegrationProvider <|-- ITaskProvider
    IIntegrationProvider <|-- IMessagingProvider
```

### Матрица реализации контрактов по провайдерам

| Интерфейс | `GoogleCalendarProvider` | `AppleCalDavProvider` | `PortalIcsFeedProvider` | `OutlookGraphProvider` (Ф2) |
| --- | :---: | :---: | :---: | :---: |
| `IIntegrationProvider` | Да | Да | Да | Да |
| `IOAuth2InteractiveProvider` | Да | — | — | Да |
| `ICredentialInteractiveProvider` | — | Да (App-Specific Password) | — | — |
| `IRefreshableCredentialProvider` | Да | — | — | Да |
| `IRevocableCredentialProvider` | Да | — | Да (локальный отзыв) | Частично |
| `ICalendarListProvider` | Да | Да | — | Да |
| `ICalendarReadProvider` | Да | Да | Да (только чтение) | Да |
| `ICalendarIncrementalSyncProvider` | Да (`syncToken`) | Да (`getctag` + `sync-collection`) | — | Да (`@odata.deltaLink`) |
| `ICalendarWriteProvider` | Да | Да | — | Да |
| `IWebhookCapableProvider` | Да (`events.watch`) | — | — | Да (`/subscriptions`) |
| `ICalendarFreeBusyProvider` | Да | Опционально | — | Да |

---

## 3. Контракты на C# (.NET 10)

Все интерфейсы и DTO размещаются по одному типу на файл в `backend/integrations/src/Application/Abstractions/` с включённым `#nullable enable`.

### 3.1 Базовый контракт провайдера и Capabilities

```csharp
namespace Integrations.Application.Abstractions;

public interface IIntegrationProvider
{
    ProviderDescriptor Descriptor { get; }
    ProviderCapabilities Capabilities { get; }

    Task<ProviderHealthResult> CheckHealthAsync(
        DecryptedCredentials credentials,
        CancellationToken cancellationToken);
}

public sealed record ProviderDescriptor(
    string ProviderKey,
    ProviderCategory Category,
    AuthKind AuthKind,
    string DisplayNameRu,
    string DisplayNameEn,
    bool IsBeta,
    bool RequiresPublicWebhookIngress);

public sealed record ProviderCapabilities(
    IReadOnlySet<ProviderCapability> Flags,
    int MaxPageSize,
    TimeSpan? RecommendedPollingInterval,
    TimeSpan? MaxWebhookTtl);
```

### 3.2 Контракты аутентификации и отзыва

```csharp
public interface IOAuth2InteractiveProvider : IIntegrationProvider
{
    Uri BuildAuthorizationUrl(OAuthAuthorizationRequest request);

    Task<ProviderAuthResult> ExchangeCodeAsync(
        OAuthCodeExchangeRequest request,
        CancellationToken cancellationToken);
}

public interface ICredentialInteractiveProvider : IIntegrationProvider
{
    Task<ProviderAuthResult> AuthenticateAndDiscoverAsync(
        InteractiveCredentialInput input,
        CancellationToken cancellationToken);
}

public interface IRefreshableCredentialProvider : IIntegrationProvider
{
    Task<ProviderTokenRefreshResult> RefreshAsync(
        DecryptedCredentials currentCredentials,
        CancellationToken cancellationToken);
}

public interface IRevocableCredentialProvider : IIntegrationProvider
{
    Task RevokeAsync(
        DecryptedCredentials credentials,
        CancellationToken cancellationToken);
}
```

### 3.3 Контракты календарного домена (`CalendarProvider`)

```csharp
public interface ICalendarListProvider : IIntegrationProvider
{
    Task<CalendarListPage> ListCalendarsAsync(
        DecryptedCredentials credentials,
        string? pageToken,
        CancellationToken cancellationToken);
}

public interface ICalendarReadProvider : IIntegrationProvider
{
    Task<CalendarEventsPage> ListEventsWindowAsync(
        DecryptedCredentials credentials,
        string externalCalendarId,
        SyncTimeWindow window,
        string? pageToken,
        CancellationToken cancellationToken);

    Task<ExternalCalendarEvent?> GetEventAsync(
        DecryptedCredentials credentials,
        string externalCalendarId,
        string externalEventId,
        CancellationToken cancellationToken);
}

public interface ICalendarIncrementalSyncProvider : IIntegrationProvider
{
    Task<CalendarDeltaPage> SyncIncrementalAsync(
        DecryptedCredentials credentials,
        string externalCalendarId,
        SyncCursorState cursor,
        string? pageToken,
        CancellationToken cancellationToken);
}

public interface ICalendarWriteProvider : IIntegrationProvider
{
    Task<ExternalWriteResult> CreateEventAsync(
        DecryptedCredentials credentials,
        string externalCalendarId,
        UnifiedCalendarEvent canonicalEvent,
        EventWriteOptions options,
        CancellationToken cancellationToken);

    Task<ExternalWriteResult> UpdateEventAsync(
        DecryptedCredentials credentials,
        string externalCalendarId,
        string externalEventId,
        UnifiedCalendarEvent canonicalEvent,
        byte[]? preservedProviderRawData,
        string? expectedETag,
        EventWriteOptions options,
        CancellationToken cancellationToken);

    Task DeleteEventAsync(
        DecryptedCredentials credentials,
        string externalCalendarId,
        string externalEventId,
        string? expectedETag,
        EventWriteOptions options,
        CancellationToken cancellationToken);
}

public interface ICalendarFreeBusyProvider : IIntegrationProvider
{
    Task<IReadOnlyList<BusyInterval>> QueryFreeBusyAsync(
        DecryptedCredentials credentials,
        IReadOnlyList<string> externalCalendarIds,
        DateTimeOffset from,
        DateTimeOffset to,
        CancellationToken cancellationToken);
}
```

### 3.4 Контракт Webhooks и задел для не-календарных категорий

```csharp
public interface IWebhookCapableProvider : IIntegrationProvider
{
    Task<WebhookSubscriptionResult> SubscribeCalendarAsync(
        DecryptedCredentials credentials,
        string externalCalendarId,
        Uri callbackUrl,
        string verifierToken,
        CancellationToken cancellationToken);

    Task UnsubscribeAsync(
        DecryptedCredentials credentials,
        string externalChannelId,
        string externalResourceId,
        CancellationToken cancellationToken);

    WebhookNotificationParseResult ParseIncomingWebhook(
        WebhookHttpEnvelope envelope);
}

// Задел контрактов других категорий (реализация на Этапе 10+, без спекулятивного раздувания в MVP)
public interface ITaskProvider : IIntegrationProvider
{
    Task<IReadOnlyList<ExternalResource>> ListTaskListsAsync(
        DecryptedCredentials credentials,
        CancellationToken cancellationToken);

    Task<TaskDeltaPage> SyncTasksAsync(
        DecryptedCredentials credentials,
        string externalListId,
        string? syncCursor,
        CancellationToken cancellationToken);
}

public interface IMessagingProvider : IIntegrationProvider
{
    Task<IReadOnlyList<ExternalResource>> ListChannelsAsync(
        DecryptedCredentials credentials,
        CancellationToken cancellationToken);

    Task PostMessageAsync(
        DecryptedCredentials credentials,
        string externalChannelId,
        OutboundMessage message,
        CancellationToken cancellationToken);
}

public interface IDocumentProvider : IIntegrationProvider
{
    Task<IReadOnlyList<ExternalResource>> ListContainersAsync(
        DecryptedCredentials credentials,
        CancellationToken cancellationToken);
}
```

---

## 4. Унифицированная модель ошибок и правила трансляции

### 4.1 Категории `IntegrationErrorCategory`

| Категория | Поведение движка / воркера | Действие для пользователя / UI |
| --- | --- | --- |
| `TransientNetwork` | Повтор с exponential backoff + jitter | Не тревожить сразу; при серии сбоев — статус `degraded` |
| `RateLimited` | Повтор не ранее `RetryAfter` (либо backoff); сброс токена бакета | Статус `syncing` / `degraded` при длительной задержке |
| `AuthenticationExpired` | Попытка 1 refresh (если применимо); иначе **стоп без повторов**, статус `reauthorization_required` | Показать кнопку «Повторно подключить» |
| `InsufficientScope` | Без повторов; статус `reauthorization_required` | Запросить повторное согласие с нужным scope |
| `SyncTokenExpired` | Немедленный перевод в `RecoverySync` (полная пересинхронизация) | Прозрачно для пользователя (бейджик «Синхронизация») |
| `PreconditionFailed` | Фиксация конфликта версии (`If-Match` 412), передача в `ConflictResolutionEngine` | Согласно политике конфликтов |
| `ResourceNotFound` | Проверка удаления календаря или события upstream; tombstone / уведомление | Оповестить о пропаже внешнего календаря |
| `PermissionDenied` | Запрет записи в read-only календарь; автопонижение конфига или `error` | Предложить переключить в `import_only` |
| `MalformedExternalData` | Пропуск/карантин битого события с записью в историю; календарь продолжает sync | Предупреждение в истории синхронизации |
| `InvalidConfiguration` | Ошибка на границе запроса (напр. недопустимый URL / SSRF) | Мгновенный ответ `400` в API |

### 4.2 Таблица трансляции ошибок провайдеров

| Источник | Оригинальный статус / код провайдера | Унифицированная категория | Сообщение / код в платформе |
| --- | --- | --- | --- |
| **Google** | HTTP `401` (`authError`, `invalidCredentials`) | `AuthenticationExpired` | `provider_token_expired` (попытка refresh) |
| **Google** | HTTP `400` на `/token` (`invalid_grant`, `unauthorized_client`) | `AuthenticationExpired` | `provider_reauth_required` |
| **Google** | HTTP `403` (`rateLimitExceeded`, `userRateLimitExceeded`) или `429` | `RateLimited` | `provider_rate_limited` |
| **Google** | HTTP `403` (`calendarUsageLimitsExceeded`) | `RateLimited` | `provider_anti_spam_throttled` |
| **Google** | HTTP `403` (`insufficientPermissions`, `forbidden`) | `PermissionDenied` | `external_calendar_read_only` |
| **Google** | HTTP `404` на `calendarId` или `eventId` | `ResourceNotFound` | `external_resource_missing` |
| **Google** | HTTP `410 Gone` на `events.list?syncToken=...` | `SyncTokenExpired` | `sync_cursor_expired` (триггер `RecoverySync`) |
| **Google** | HTTP `412 Precondition Failed` (`If-Match`) | `PreconditionFailed` | `external_etag_mismatch` |
| **Google** | HTTP `500`, `502`, `503`, `504`, `TimeoutException` | `TransientNetwork` | `provider_temporarily_unavailable` |
| **Apple CalDAV** | HTTP `401 Unauthorized` / `403` на login/discovery | `AuthenticationExpired` | `apple_app_password_invalid` |
| **Apple CalDAV** | HTTP `403` / `409` с XML `<DAV:valid-sync-token/>` | `SyncTokenExpired` | `sync_cursor_expired` (триггер `RecoverySync`) |
| **Apple CalDAV** | HTTP `403` без записи (календарь read-only / подписка) | `PermissionDenied` | `external_calendar_read_only` |
| **Apple CalDAV** | HTTP `404 Not Found` на коллекции или `.ics` | `ResourceNotFound` | `external_resource_missing` |
| **Apple CalDAV** | HTTP `412 Precondition Failed` на `PUT`/`DELETE` | `PreconditionFailed` | `external_etag_mismatch` |
| **Apple CalDAV** | HTTP `429` или `503` (недокументированный throttle iCloud) | `RateLimited` | `provider_rate_limited` |
| **Apple CalDAV** | Битый XML / попытка DTD / непарсящийся `VCALENDAR` | `MalformedExternalData` | `malformed_external_payload` |
