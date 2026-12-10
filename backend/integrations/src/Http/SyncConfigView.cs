namespace Integrations.Http;

internal sealed record SyncConfigView(Guid Id, bool IsEnabled, string Direction, string ConflictPolicy,
    string InternalTargetKind, string InternalTargetId, bool AutomaticSync, int AutoSyncIntervalMinutes,
    int Revision, DateTimeOffset? LastSuccessAt, DateTimeOffset? LastAttemptAt, string SyncPhase, Guid? InitialSyncJobId = null);
