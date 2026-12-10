using Microsoft.EntityFrameworkCore;

namespace LibraryService.Storage;

internal static class CatalogOverview
{
    internal static async Task<object> ReadAsync(LibraryDb db, TimeProvider clock, CancellationToken ct)
    {
        var pending = db.Outbox.AsNoTracking().Where(x => x.PublishedAt == null);
        return new
        {
            updatedAt = clock.GetUtcNow(),
            active = await db.Books.CountAsync(x => !x.Withdrawn, ct),
            withdrawn = await db.Books.CountAsync(x => x.Withdrawn, ct),
            rejected = await db.Rejections.CountAsync(ct),
            pending = await pending.CountAsync(ct),
            oldestPendingAt = await pending.MinAsync(x => (DateTimeOffset?)x.OccurredAt, ct),
            lastImportedAt = await db.Outbox.Where(x => x.Version == 1).MaxAsync(x => (DateTimeOffset?)x.OccurredAt, ct)
        };
    }
}
