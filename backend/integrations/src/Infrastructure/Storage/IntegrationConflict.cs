using Integrations.Domain;

namespace Integrations.Infrastructure.Storage;

public sealed class IntegrationConflict
{
    public Guid Id { get; set; }
    public Guid SyncConfigId { get; set; }
    public Guid? MappingId { get; set; }
    public Guid OwnerAccountId { get; set; }
    public string ConflictType { get; set; } = "";
    public string Status { get; set; } = "";
    public ConflictPolicy AppliedPolicy { get; set; }
    public string? BaseSnapshotJson { get; set; }
    public string? InternalSnapshotJson { get; set; }
    public string? ExternalSnapshotJson { get; set; }
    public string[] ConflictingFields { get; set; } = [];
    public DateTimeOffset? ResolvedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public uint RowVersion { get; set; }
}
