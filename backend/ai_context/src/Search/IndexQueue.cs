using System.Data;
using System.Diagnostics;
using System.Text.Json;
using AiContext.Library;
using AiContext.Storage;
using Microsoft.EntityFrameworkCore;

namespace AiContext.Search;

public sealed class IndexQueue(ContextDb db, ISearchIndex index, TimeProvider clock, IndexMetrics metrics, ILogger<IndexQueue> log, ElasticIndex? libraryIndex = null)
{
    public async Task<bool> ProcessOneAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var job = await db.IndexJobs.AsNoTracking().Where(x => x.AvailableAt <= now).OrderBy(x => x.AvailableAt)
            .ThenBy(x => x.QueuedAt).FirstOrDefaultAsync(ct);
        if (job == null) return false;
        var pending = db.IndexJobs.Where(x => x.Source == job.Source && x.EntityType == job.EntityType && x.EntityId == job.EntityId &&
            x.EntityVersion == job.EntityVersion);
        var start = Stopwatch.GetTimestamp();
        try
        {
            if (job.Source == LibraryCatalog.Source)
            {
                var row = await db.LibraryRecords.AsNoTracking().SingleAsync(x => x.Id == job.EntityId, ct);
                if (row.Version != job.EntityVersion) return true;
                await (libraryIndex ?? throw new InvalidOperationException("Missing library index"))
                    .WriteLibraryAsync(LibraryCatalog.Read(row), ct);
            }
            else
            {
                var projection = await db.Projections.AsNoTracking().SingleAsync(x => x.Source == job.Source &&
                    x.EntityType == job.EntityType && x.EntityId == job.EntityId, ct);
                if (projection.EntityVersion != job.EntityVersion) return true;
                await index.WriteAsync(projection, ct);
            }
            metrics.Observe(true, Stopwatch.GetElapsedTime(start));
        }
        catch (Exception ex) when (!ct.IsCancellationRequested && ex is HttpRequestException or OperationCanceledException or JsonException or KeyNotFoundException or InvalidOperationException)
        {
            metrics.Observe(false, Stopwatch.GetElapsedTime(start));
            log.LogWarning("Index write failed ({Failure}); queued for retry", ex.GetType().Name);
            var retry = clock.GetUtcNow().AddSeconds(Math.Min(120, Math.Pow(2, Math.Min(job.Attempts + 1, 7))));
            await pending.Where(x => x.Attempts == job.Attempts).ExecuteUpdateAsync(set => set
                .SetProperty(x => x.Attempts, x => x.Attempts + 1).SetProperty(x => x.AvailableAt, retry), ct);
            return true;
        }
        await pending.ExecuteDeleteAsync(ct);
        return true;
    }

    public static async Task ReplayAsync(ContextDb db, TimeProvider clock, CancellationToken ct)
    {
        // Operator runs with the AI Context workers stopped. Each batch is independently repeatable.
        for (int skip = 0; ; skip += 256)
        {
            await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
            var batch = await db.Projections.AsNoTracking().OrderBy(x => x.Source).ThenBy(x => x.EntityType)
                .ThenBy(x => x.EntityId).Skip(skip).Take(256).ToListAsync(ct);
            foreach (var p in batch)
                await EnqueueAsync(db, p.Source, p.EntityType, p.EntityId, p.EntityVersion, clock.GetUtcNow(), ct);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            db.ChangeTracker.Clear();
            if (batch.Count < 256) break;
        }
        for (int skip = 0; ; skip += 256)
        {
            await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
            var batch = await db.LibraryRecords.AsNoTracking().OrderBy(x => x.Id).Skip(skip).Take(256).ToListAsync(ct);
            foreach (var row in batch)
                await EnqueueAsync(db, LibraryCatalog.Source, LibraryCatalog.Kind, row.Id, row.Version, clock.GetUtcNow(), ct);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            db.ChangeTracker.Clear();
            if (batch.Count < 256) return;
        }
    }

    internal static async Task EnqueueAsync(ContextDb db, string source, string kind, string id, long version,
        DateTimeOffset now, CancellationToken ct)
    {
        var job = await db.IndexJobs.FindAsync([source, kind, id], ct);
        if (job == null)
        {
            job = new() { Source = source, EntityType = kind, EntityId = id, QueuedAt = now };
            db.IndexJobs.Add(job);
        }
        job.EntityVersion = version;
        job.AvailableAt = now;
        job.Attempts = 0;
    }
}
