namespace Integrations.Infrastructure.Storage;

public sealed class IntegrationSyncState
{
    public Guid SyncConfigId { get; set; }
    public string? SyncToken { get; set; }
    public string? PaginationCheckpointJson { get; set; }
    public DateTimeOffset? LastAttemptAt { get; set; }
    public DateTimeOffset? LastSuccessAt { get; set; }
    public DateTimeOffset? NextScheduledSyncAt { get; set; }
    public int ConsecutiveFailures { get; set; }
    public Guid? ActiveLeaseJobId { get; set; }
    public DateTimeOffset? ActiveLeaseUntil { get; set; }
    public string? LastSyncStatsJson { get; set; }
    public uint RowVersion { get; set; }
}
