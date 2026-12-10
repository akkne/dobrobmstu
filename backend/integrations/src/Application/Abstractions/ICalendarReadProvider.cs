namespace Integrations.Application.Abstractions;

public interface ICalendarReadProvider : IIntegrationProvider
{
    Task<CalendarDeltaPage> ListEventsAsync(DecryptedCredentials credentials,
        ExternalCalendar calendar, string? pageToken, CancellationToken cancellationToken);

    Task<ExternalCalendarEvent?> GetEventAsync(DecryptedCredentials credentials,
        ExternalCalendar calendar, string externalEventId, CancellationToken cancellationToken);
}
