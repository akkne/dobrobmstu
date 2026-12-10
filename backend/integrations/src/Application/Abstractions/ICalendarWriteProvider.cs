using Integrations.Domain;

namespace Integrations.Application.Abstractions;

public interface ICalendarWriteProvider : IIntegrationProvider
{
    string CreateExternalId(ExternalCalendar calendar, EventWriteOptions options);

    Task<ExternalCalendarEvent> CreateEventAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
        UnifiedCalendarEvent calendarEvent, EventWriteOptions options, CancellationToken cancellationToken);

    Task<ExternalCalendarEvent> UpdateEventAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
        ExternalCalendarEvent previous, UnifiedCalendarEvent calendarEvent, EventWriteOptions options,
        CancellationToken cancellationToken);

    Task DeleteEventAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
        ExternalCalendarEvent previous, CancellationToken cancellationToken);
}
