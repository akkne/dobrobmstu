using Integrations.Infrastructure.Jobs;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Http;

internal static class IntegrationOverview
{
    internal static async Task<object> ReadAsync(IntegrationsDatabase database, TimeProvider clock, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var jobs = database.IntegrationSyncJobs.AsNoTracking();
        var pending = jobs.Where(x => JobStatuses.Active.Contains(x.Status));
        var lastSuccessfulAt = await jobs.Where(x => x.Status == JobStatuses.Succeeded).MaxAsync(x => x.CompletedAt, ct);
        var failures = await jobs.Where(x => x.Status == JobStatuses.Dead && x.CompletedAt >= now.AddDays(-1) && x.CompletedAt < now)
            .GroupBy(x => x.ErrorCode ?? "unknown").Select(g => new { Code = g.Key, Count = g.Count() })
            .OrderByDescending(x => x.Count).ThenBy(x => x.Code).Take(12).ToArrayAsync(ct);
        return new
        {
            updatedAt = now,
            lastSuccessfulAt,
            pending = await pending.CountAsync(ct),
            retrying = await jobs.CountAsync(x => x.Status == JobStatuses.Retry, ct),
            oldestPendingAt = await pending.MinAsync(x => (DateTimeOffset?)x.CreatedAt, ct),
            unresolved = await database.IntegrationConflicts.CountAsync(x => x.Status == "pending_user", ct),
            failures
        };
    }
}
