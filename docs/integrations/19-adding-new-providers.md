# 19. Руководство по добавлению нового провайдера

---

## 1. Принципы

Добавление нового провайдера (например, **Microsoft Outlook Calendar** на Фазе 2 или **Todoist / Slack / Notion** на Фазе 3) **не должно требовать изменений** в `SynchronizationEngine`, `ConnectionManager`, `CredentialManager`, `WebhookRouter` или коде других адаптеров.

---

## 2. Пошаговый чеклист разработчика

### Шаг 1. Определить категорию и набор Capabilities
1. Если провайдер относится к существующей категории (`calendar`), переиспользуйте существующие интерфейсы (`ICalendarListProvider`, `ICalendarReadProvider`, `ICalendarIncrementalSyncProvider`, `ICalendarWriteProvider`, `IWebhookCapableProvider`).
2. Если это первая реализация новой категории (например, `tasks` для Todoist/Jira или `messaging` для Slack/Teams):
   - Дополните доменные модели в `Domain/<Category>/` (например, `UnifiedTaskItem`).
   - Уточните соответствующий контракт в `Application/Abstractions/` (`ITaskProvider`, `IMessagingProvider`).
   - Создайте целевой порт внутренней синхронизации (например, `ITaskDomainPort`) и доменный движок/стратегию синхронизации для этой категории, переиспользуя `ConnectionManager`, `AuthenticationManager`, `CredentialManager`, `JobScheduler` и `WebhookRouter`.

### Шаг 2. Создать спецификацию адаптера
По правилам [docs/integrations/README.md](README.md) перед написанием кода создайте `backend/integrations/src/Infrastructure/Providers/<ProviderName>/<ProviderName>Provider.api.md` по шаблону [adapter.api.md](adapter.api.md): укажите точные URL, версии API, scopes, лимиты, форматы, таймауты и правила проверки на тестовом аккаунте.

### Шаг 3. Реализовать адаптер в `Infrastructure/Providers/<ProviderName>/`
Соблюдая правило «один класс/интерфейс/record — один файл» ([code-style.md](../code-style.md)):
1. `<Name>Provider.cs` — класс `sealed`, реализующий `IIntegrationProvider` + только поддерживаемые capability-интерфейсы; статический `ProviderDescriptor` и `ProviderCapabilities`.
2. `<Name>ApiClient.cs` — типизированный HTTP-клиент (подключённый к `SsrfSafeHttpHandlerFactory` и OpenTelemetry).
3. `<Name>Mapper.cs` — преобразование внешнего JSON/XML в каноническую модель (`UnifiedCalendarEvent`) с сохранением неизвестных полей в `PreservedProviderRawData`.
4. `<Name>ErrorTranslator.cs` — трансляция всех HTTP-статусов и кодов ошибок провайдера в `IntegrationProviderException` и `IntegrationErrorCategory`.

### Шаг 4. Зарегистрировать провайдер и конфигурацию
1. Создайте `<Name>Options.cs` в `Configuration/` с `[Required]` / `ValidateOnStart()`.
2. Добавьте опции в `.env.example` (с безопасными пустыми полями для секретов и feature flag `*_ENABLED=false` для работы портала офлайн).
3. Зарегистрируйте провайдер в `ServiceRegistration.cs`:
   ```csharp
   services.AddSingleton<IIntegrationProvider, OutlookGraphProvider>();
   ```
   `ProviderRegistry` и `CapabilityRegistry` автоматически подхватят новый адаптер, а `GET /api/v1/integrations/providers` отдаст его в каталог фронтенда.

### Шаг 5. Обновить UI-метаданные и локализацию
- Добавьте иконку, локализованное название/описание (RU и EN) и при необходимости кастомный шаг онбординга (если авторизация отличается от стандартного OAuth 2.0 redirect) в `frontend/src/features/integrations/`.

### Шаг 6. Прогнать контрактный test suite
1. Подключите новый провайдер к общим тестам `CalendarProviderContractTests` (или `TaskProviderContractTests`), передав фикстуры ответов API / WireMock.
2. Обязательно покройте: пагинацию, expired sync cursor (`410`), rate limit (`429`), `ETag` конфликт (`412`), трансляцию `401` в `AuthenticationExpired`, отсутствие рассылки приглашений гостям и маскирование секретов в логах.

## Точки расширения в репозитории

1. Добавьте адаптер в `backend/integrations/src/Infrastructure/Providers/<ProviderName>/`. Объявите стабильный ключ, категорию и реально доступные возможности. Для календаря используйте `ICalendarListProvider`, `ICalendarReadProvider` и при необходимости `ICalendarWriteProvider`, `ICalendarIncrementalSyncProvider`, `IWebhookCapableProvider`.
2. Реализуйте соответствующий контракт авторизации. Поместите разбор протокола, преобразование событий и трансляцию ошибок в адаптер. Соблюдайте ожидаемую ревизию/ETag, восстанавливаемый идентификатор создания и ограничение исходящих уведомлений.
3. Зарегистрируйте отдельный HttpClient и провайдер в `Configuration/ProviderRegistration.cs`. Задайте настройки провайдера и управление доступностью. Для остальных ключей `ProviderAvailability` использует `Integrations:Providers:<key>:Enabled`. Просмотрите, какие данные и разрешения появляются в API и UI.
4. Добавьте RU/EN названия и форму аутентификации для нового механизма. Каталог и направления отображаются из backend. Добавьте контрактные HTTP-фикстуры и проверки разрешений, курсоров, отмены и неопределённого результата записи.
5. Обновите Compose и документацию, добавьте тестовый аккаунт и прогоните [сценарии приёмки](implementation-status.md). Подключение новой предметной категории использует тот же реестр и хранилище; добавьте специализированный доменный порт для её объектов.

[Исходники сервиса](../../backend/integrations/src/) · [Тесты](../../backend/integrations/tests/)
