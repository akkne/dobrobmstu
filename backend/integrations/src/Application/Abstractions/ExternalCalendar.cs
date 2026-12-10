namespace Integrations.Application.Abstractions;

public sealed record ExternalCalendar(
    string Id,
    string DisplayName,
    CalendarAccessRole AccessRole,
    string? TimeZone = null,
    bool IsPrimary = false,
    IReadOnlySet<ProviderCapability>? Capabilities = null);
