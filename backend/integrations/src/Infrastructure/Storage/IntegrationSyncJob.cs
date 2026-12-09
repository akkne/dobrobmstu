namespace Integrations.Infrastructure.Storage;

public sealed class IntegrationSyncJob
{
    public Guid Id { get; set; }
    public Guid OwnerAccountId { get; set; }
    public Guid ConnectionId { get; set; }
    public Guid? SyncConfigId { get; set; }
    public string JobKind { get; set; } = "";
    public string? FollowUpKind { get; set; }
    public string Status { get; set; } = "";
    public short Priority { get; set; } = 50;
    public string DeduplicationKey { get; set; } = "";
    public string? IdempotencyKey { get; set; }
    public string PayloadJson { get; set; } = "{}";
    public int Attempt { get; set; }
    public int MaxAttempts { get; set; } = 6;
    public DateTimeOffset NextRunAt { get; set; }
    public Guid? LockedByWorker { get; set; }
    public DateTimeOffset? LockedUntil { get; set; }
    public DateTimeOffset? StartedAt { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }
    public string? ErrorCode { get; set; }
    public Guid CorrelationId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public uint RowVersion { get; set; }
}
