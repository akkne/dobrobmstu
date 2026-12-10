namespace Integrations.Application.Abstractions;

public enum ProviderCapability
{
    CalendarList,
    CalendarRead,
    CalendarWrite,
    IncrementalSyncToken,
    CollectionTagPolling,
    WebhookPush,
    AttendeeSilentUpdate
}
