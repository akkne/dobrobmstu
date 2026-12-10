using News.Domain;

namespace News.Application;

public sealed class NewsService(INewsStore store, TimeProvider time, NewsMetrics metrics, IMediaStore jobs)
{
    public async Task<Article> CreateAsync(Guid author, string title, string body, NewsStatus status, CancellationToken ct)
    {
        MarkdownPolicy.Validate(body, []);
        var article = Article.Create(Guid.NewGuid(), author, title, body, status, CurrentTime());
        store.Add(article);
        await store.SaveAsync(ct);
        if (article.Status == NewsStatus.Published)
            metrics.RecordPublication();
        return article;
    }

    public async Task<Article> ReviseAsync(Guid id, long revision, string? title, string? body, NewsStatus? status, CancellationToken ct)
    {
        var article = await GetForEditAsync(id, ct);
        article.RequireRevision(revision);
        if (body is not null)
            MarkdownPolicy.Validate(body, article.Attachments);
        var wasPublished = article.Status == NewsStatus.Published;
        article.Revise(revision, title, body, status, CurrentTime());
        await store.SaveAsync(ct);
        if (!wasPublished && article.Status == NewsStatus.Published)
            metrics.RecordPublication();
        return article;
    }

    public async Task DeleteAsync(Guid id, long revision, CancellationToken ct)
    {
        var article = await GetForEditAsync(id, ct);
        var now = CurrentTime();
        article.Delete(revision, now);
        foreach (var attachment in article.Attachments)
            jobs.Enqueue(new CleanupJob(attachment.ObjectKey, now));
        article.Attachments.Clear();
        await store.SaveAsync(ct);
    }

    public async Task<Article> ReadAsync(Guid id, bool publicOnly, CancellationToken ct) =>
        await store.ReadAsync(id, publicOnly, ct) ?? throw new NewsException(NewsError.NotFound);

    public Task<IReadOnlyList<Article>> ListAsync(NewsQuery query, CancellationToken ct) =>
        query.Limit is < 1 or > 100
            ? throw new NewsException(NewsError.InvalidInput)
            : store.ListAsync(query, ct);

    private DateTimeOffset CurrentTime()
    {
        // PostgreSQL timestamptz stores microseconds. Preserve equality across a write and re-read.
        var ticks = time.GetUtcNow().UtcTicks;
        return new DateTimeOffset(ticks - ticks % TimeSpan.TicksPerMicrosecond, TimeSpan.Zero);
    }

    private async Task<Article> GetForEditAsync(Guid id, CancellationToken ct) =>
        await store.LoadForEditAsync(id, ct) ?? throw new NewsException(NewsError.NotFound);
}
