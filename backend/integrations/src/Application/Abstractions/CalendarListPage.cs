namespace Integrations.Application.Abstractions;

public sealed record CalendarListPage(IReadOnlyList<ExternalCalendar> Items, string? NextPageToken = null);
