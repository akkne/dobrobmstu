namespace Integrations.Domain;

public sealed record UnifiedCalendarEvent(
    string Title,
    string? Description,
    string? Location,
    EventTimeSpec Time,
    EventStatus Status = EventStatus.Confirmed,
    IReadOnlyList<string>? Recurrence = null,
    string? RecurringMasterExternalId = null,
    EventTimeSpec? OriginalOccurrence = null);
