using Integrations.Domain;

namespace Integrations.Application.Abstractions;

public sealed record ExternalCalendarEvent(
    string Id,
    string? ETag,
    UnifiedCalendarEvent? Event,
    bool IsDeleted = false,
    bool CanEdit = true,
    byte[]? ProviderData = null,
    string? OperationId = null,
    string? ResourceKey = null);
