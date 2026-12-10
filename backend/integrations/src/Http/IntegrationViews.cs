using System.Text.Json;
using Integrations.Domain;
using Integrations.Infrastructure.Storage;

namespace Integrations.Http;

internal static class IntegrationViews
{
    internal static object Connection(IntegrationConnection item) => new
    {
        item.Id,
        item.ProviderKey,
        category = Name(item.Category),
        item.ExternalAccountLabel,
        status = Name(item.Status),
        item.LastHealthCheckAt,
        item.LastErrorCode,
        item.CreatedAt,
        item.UpdatedAt
    };

    internal static SyncConfigView Config(IntegrationSyncConfig config, IntegrationSyncState? state, Guid? initialJobId = null) =>
        new(config.Id, config.IsEnabled, Name(config.Direction), Name(config.ConflictPolicy), config.InternalTargetKind,
            config.InternalTargetId, config.AutomaticSync, config.AutoSyncIntervalMinutes, config.Version, state?.LastSuccessAt,
            state?.LastAttemptAt, !config.IsEnabled ? "blocked" : state?.ConsecutiveFailures > 0 ? "degraded" : "idle", initialJobId);

    internal static object Job(IntegrationSyncJob job) => new
    {
        job.Id,
        job.ConnectionId,
        job.SyncConfigId,
        kind = job.JobKind,
        job.Status,
        job.Attempt,
        job.CreatedAt,
        job.StartedAt,
        job.CompletedAt,
        job.ErrorCode
    };

    internal static string Name<T>(T value) where T : struct, Enum =>
        JsonNamingPolicy.SnakeCaseLower.ConvertName(value.ToString());
}
