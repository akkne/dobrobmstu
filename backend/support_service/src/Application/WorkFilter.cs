namespace SupportService.Application;

internal sealed record WorkFilter(string View, string? Service, string? Status, string? Priority, string? Search,
    Guid ActorId, int Offset, int Limit, DateTimeOffset Now, DateTimeOffset? From, DateTimeOffset? To);
