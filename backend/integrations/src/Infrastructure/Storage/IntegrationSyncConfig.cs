using Integrations.Domain;

namespace Integrations.Infrastructure.Storage;

public sealed class IntegrationSyncConfig
{
    public Guid Id { get; set; }
    public Guid ConnectionId { get; set; }
    public Guid ExternalResourceId { get; set; }
    public Guid OwnerAccountId { get; set; }
    public string InternalTargetKind { get; set; } = "";
    public string InternalTargetId { get; set; } = "";
    public bool IsEnabled { get; set; }
    public bool AutomaticSync { get; set; } = true;
    public SyncDirection Direction { get; set; }
    public ConflictPolicy ConflictPolicy { get; set; }
    public int SyncWindowPastDays { get; set; } = 30;
    public int SyncWindowFutureDays { get; set; } = 180;
    public int AutoSyncIntervalMinutes { get; set; } = 15;
    public int Version { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}
