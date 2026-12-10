using Integrations.Domain;

namespace Integrations.Infrastructure.Storage;

internal sealed record SyncConfigurationInput(
    bool IsEnabled,
    SyncDirection Direction,
    string? InternalTargetKind = null,
    string? InternalTargetId = null,
    ConflictPolicy ConflictPolicy = ConflictPolicy.ExternalWinsWithBackup,
    bool AutomaticSync = true,
    int AutoSyncIntervalMinutes = 15,
    bool SuppressAttendeeNotifications = true,
    int? ExpectedRevision = null);
