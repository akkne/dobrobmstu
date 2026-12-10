namespace Notifications.Application;

internal sealed record DeliveryRow
{
    public Guid NoticeId { get; init; }
    public required string Type { get; init; }
    public required string State { get; init; }
    public DateTimeOffset CreatedAt { get; init; }
    public DateTimeOffset DueAt { get; init; }
    public DateTimeOffset ExpiresAt { get; init; }
    public DateTimeOffset? DeliveredAt { get; init; }
    public int Attempts { get; init; }
}
