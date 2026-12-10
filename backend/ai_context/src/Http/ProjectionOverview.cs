using AiContext.Storage;
using Microsoft.EntityFrameworkCore;

namespace AiContext.Http;

internal static class ProjectionOverview
{
    internal static async Task<object> ReadAsync(ContextDb db, TimeProvider clock, CancellationToken ct)
    {
        var jobs = db.IndexJobs.AsNoTracking();
        return new
        {
            updatedAt = clock.GetUtcNow(),
            pending = await jobs.CountAsync(ct),
            retrying = await jobs.CountAsync(x => x.Attempts > 0, ct),
            oldestPendingAt = await jobs.MinAsync(x => (DateTimeOffset?)x.QueuedAt, ct),
            rejected = await db.Rejected.CountAsync(x => x.ResolvedAt == null, ct),
            lastEventAt = await db.History.MaxAsync(x => (DateTimeOffset?)x.OccurredAt, ct)
        };
    }
}
