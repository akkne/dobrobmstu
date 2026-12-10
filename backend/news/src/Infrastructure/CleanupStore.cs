using Microsoft.EntityFrameworkCore;
using News.Application;
using News.Domain;

namespace News.Infrastructure;

internal sealed class CleanupStore(NewsDb db) : IMediaStore
{
    public void Enqueue(CleanupJob job) => db.CleanupJobs.Add(job);
    public void RemoveJob(CleanupJob job) => db.CleanupJobs.Remove(job);
    public Task<int> PendingAsync(CancellationToken ct) => db.CleanupJobs.CountAsync(ct);

    public async Task<CleanupClaim?> ClaimAsync(DateTimeOffset now, CancellationToken ct)
    {
        var job = await db.CleanupJobs.AsNoTracking().Where(x => x.DueAt <= now)
            .OrderBy(x => x.DueAt).ThenBy(x => x.Id).FirstOrDefaultAsync(ct);
        if (job is null)
            return null;

        var affected = await db.CleanupJobs.Where(x => x.Id == job.Id && x.Attempts == job.Attempts && x.DueAt <= now)
            .ExecuteUpdateAsync(set => set
                .SetProperty(x => x.Attempts, x => x.Attempts + 1)
                .SetProperty(x => x.DueAt, now.AddMinutes(2)), ct);
        return affected == 1 ? new CleanupClaim(job.Id, job.ObjectKey, job.Attempts + 1) : null;
    }

    public async Task CompleteAsync(CleanupClaim claim, string? error, DateTimeOffset retry, CancellationToken ct)
    {
        var owned = db.CleanupJobs.Where(x => x.Id == claim.Id && x.Attempts == claim.Attempts);
        if (error is null)
            await owned.ExecuteDeleteAsync(ct);
        else
            await owned.ExecuteUpdateAsync(set => set.SetProperty(x => x.LastError, error)
                .SetProperty(x => x.DueAt, retry), ct);
    }
}
