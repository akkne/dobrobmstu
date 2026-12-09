# ADR-0004: Capability-based контракты провайдеров

- **Статус:** Принято
- **Дата:** 2026-12-09

## Контекст
Провайдеры существенно различаются по возможностям: Google поддерживает OAuth 2.0 + webhooks + `sendUpdates=none`, Apple iCloud работает по Basic Auth CalDAV без webhooks и refresh-токенов, ICS-подписка поддерживает только чтение, а будущие провайдеры (Todoist, Slack, Notion, Jira) относятся к другим предметным категориям.

## Рассмотренные альтернативы
1. **Единый «толстый» интерфейс `ICalendarProvider` с `NotSupportedException`:** хрупкость, нарушение ISP, утечка условной логики во все вызывающие слои.
2. **Разделение на базовый `IIntegrationProvider` + гранулярные capability-интерфейсы и машинный `CapabilityRegistry`.**

## Решение
Применить **Capability-based архитектуру** ([04-provider-architecture.md](../04-provider-architecture.md)): базовый `IIntegrationProvider` содержит только дескриптор, флаги `ProviderCapabilities` и `CheckHealthAsync`. Аутентификация (`IOAuth2InteractiveProvider`, `ICredentialInteractiveProvider`, `IRefreshableCredentialProvider`), календарные операции (`ICalendarListProvider`, `ICalendarReadProvider`, `ICalendarIncrementalSyncProvider`, `ICalendarWriteProvider`), webhooks (`IWebhookCapableProvider`) и будущие категории (`ITaskProvider`, `IMessagingProvider`, `IDocumentProvider`) оформляются отдельными интерфейсами.

## Компромиссы и последствия
- **Плюсы:** ни один адаптер не реализует заглушки; ядро и UI автоматически адаптируют поведение (polling vs webhook, read-only vs read-write); добавление нового провайдера не затрагивает существующие.
- **Минусы:** требуется явная проверка поддержки capability через `ICapabilityRegistry` перед вызовом опциональной операции.
