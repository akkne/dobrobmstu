namespace Notifications.Application;

internal sealed record DeliveryRow(Guid NoticeId, string Type, string State, DateTimeOffset CreatedAt,
    DateTimeOffset DueAt, DateTimeOffset ExpiresAt, DateTimeOffset? DeliveredAt, int Attempts);
