namespace Integrations.Application.Abstractions;

public interface ICalendarIncrementalSyncProvider : IIntegrationProvider
{
    Task<CalendarDeltaPage> SyncIncrementalAsync(DecryptedCredentials credentials,
        ExternalCalendar calendar, string cursor, string? pageToken, CancellationToken cancellationToken);
}
