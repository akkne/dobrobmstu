using Microsoft.EntityFrameworkCore;
using News.Domain;
using News.Infrastructure;

namespace News.Http;

internal static class NewsOverview
{
    internal static async Task<IResult> ReadAsync(int? days, NewsDb db, TimeProvider clock, CancellationToken ct)
    {
        if (days is not (null or 1 or 7 or 30)) return Results.BadRequest();
        var now = clock.GetUtcNow();
        var from = now.AddDays(-(days ?? 1));
        var previousFrom = now.AddDays(-2 * (days ?? 1));
        var overview = await db.Articles.AsNoTracking().Where(x => x.DeletedAt == null).GroupBy(_ => 1)
            .Select(g => new
            {
                Drafts = g.Count(x => x.Status == NewsStatus.Draft),
                Published = g.Count(x => x.Status == NewsStatus.Published),
                Current = g.Count(x => x.PublishedAt >= from && x.PublishedAt < now),
                Previous = g.Count(x => x.PublishedAt >= previousFrom && x.PublishedAt < from)
            }).SingleOrDefaultAsync(ct);
        return Results.Ok(new
        {
            updatedAt = now,
            drafts = overview?.Drafts ?? 0,
            published = overview?.Published ?? 0,
            current = overview?.Current ?? 0,
            previous = overview?.Previous ?? 0
        });
    }
}
