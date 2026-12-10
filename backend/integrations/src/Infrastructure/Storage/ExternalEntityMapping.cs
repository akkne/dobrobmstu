namespace Integrations.Infrastructure.Storage;

public sealed class ExternalEntityMapping
{
    public Guid Id { get; set; }
    public Guid SyncConfigId { get; set; }
    public Guid OwnerAccountId { get; set; }
    public Guid InternalEntityId { get; set; }
    public string ExternalEntityId { get; set; } = "";
    public string? ExternalResourceHref { get; set; }
    public string? ExternalETag { get; set; }
    public long InternalRevision { get; set; }
    public string? LastSyncedCanonicalHash { get; set; }
    public string? LastSyncedSnapshotJson { get; set; }
    public byte[]? PreservedProviderRawData { get; set; }
    public bool Imported { get; set; }
    public Guid? LastWriteOperationId { get; set; }
    public Guid? LastSeenSnapshotId { get; set; }
    public bool HasConflict { get; set; }
    public DateTimeOffset? TombstonedAt { get; set; }
    public DateTimeOffset LastSyncedAt { get; set; }
}
