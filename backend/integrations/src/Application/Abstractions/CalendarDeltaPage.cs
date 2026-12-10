namespace Integrations.Application.Abstractions;

public sealed record CalendarDeltaPage(
    IReadOnlyList<ExternalCalendarEvent> Items,
    string? NextPageToken = null,
    string? NextCursor = null,
    IReadOnlyList<string>? ReconciledResourceKeys = null);
