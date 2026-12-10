namespace Integrations.Application.Abstractions;

public interface ICalendarListProvider : IIntegrationProvider
{
    Task<CalendarListPage> ListCalendarsAsync(
        DecryptedCredentials credentials, string? pageToken, CancellationToken cancellationToken);
}
