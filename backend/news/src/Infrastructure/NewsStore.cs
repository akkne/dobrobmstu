using Microsoft.EntityFrameworkCore;
using News.Application;
using News.Domain;

namespace News.Infrastructure;

public sealed class NewsStore(NewsDb db) : INewsStore
{
    public Task<Article?> ReadAsync(Guid id, bool publicOnly, CancellationToken ct) =>
        Visible(publicOnly).AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct);

    public Task<Article?> LoadForEditAsync(Guid id, CancellationToken ct) =>
        Visible(publicOnly: false).SingleOrDefaultAsync(x => x.Id == id, ct);

    public async Task<IReadOnlyList<Article>> ListAsync(NewsQuery query, CancellationToken ct)
    {
        var rows = Visible(query.PublicOnly).AsNoTracking();
        if (query.Status is { } status)
            rows = rows.Where(x => x.Status == status);

        if (query.PublicOnly)
        {
            if (query.After is { } after)
                rows = rows.Where(x => x.PublishedAt < after.Timestamp ||
                    x.PublishedAt == after.Timestamp && x.Id.CompareTo(after.Id) < 0);
            return await rows.OrderByDescending(x => x.PublishedAt).ThenByDescending(x => x.Id)
                .Take(query.Limit + 1).ToListAsync(ct);
        }

        if (query.After is { } adminAfter)
            rows = rows.Where(x => x.UpdatedAt < adminAfter.Timestamp ||
                x.UpdatedAt == adminAfter.Timestamp && x.Id.CompareTo(adminAfter.Id) < 0);
        return await rows.OrderByDescending(x => x.UpdatedAt).ThenByDescending(x => x.Id)
            .Take(query.Limit + 1).ToListAsync(ct);
    }

    public void Add(Article article) => db.Articles.Add(article);

    public async Task SaveAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new NewsException(NewsError.ConcurrentUpdate);
        }
    }

    private IQueryable<Article> Visible(bool publicOnly)
    {
        var rows = db.Articles.Include(x => x.Attachments).Where(x => x.DeletedAt == null);
        return publicOnly ? rows.Where(x => x.Status == NewsStatus.Published) : rows;
    }
}
