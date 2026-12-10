using News.Domain;

namespace News.Application;

public sealed class MediaService(INewsStore articles, IMediaStore jobs, IMediaObjects objects,
    ISignedReadCache cache, MediaLimits limits, TimeProvider time, NewsMetrics metrics)
{
    public static readonly TimeSpan UploadBudget = TimeSpan.FromMinutes(8);
    private static readonly TimeSpan IntentLifetime = TimeSpan.FromMinutes(15);

    public async Task<Article> AddAsync(Guid id, long revision, UploadFile file, CancellationToken ct)
    {
        var article = await GetForEditAsync(id, ct);
        article.RequireRevision(revision);
        if (article.Attachments.Count >= limits.Attachments ||
            article.Attachments.Sum(x => x.SizeBytes) > limits.ArticleBytes - file.SizeBytes)
            throw new NewsException(NewsError.MediaTooLarge);

        var mediaId = Guid.NewGuid();
        var key = $"news/{id:N}/{mediaId:N}";
        var intent = new CleanupJob(key, time.GetUtcNow() + IntentLifetime);
        jobs.Enqueue(intent);
        await articles.SaveAsync(ct);

        await objects.PutAsync(key, file, ct);
        ct.ThrowIfCancellationRequested();
        var now = time.GetUtcNow();
        if (now >= intent.DueAt)
            throw new NewsException(NewsError.MediaUnavailable);
        var position = article.Attachments.Count == 0 ? 0 : article.Attachments.Max(x => x.SortOrder) + 1;
        article.AddAttachment(new Attachment(mediaId, id, key, file.DisplayName, file.MediaType,
            file.SizeBytes, position, now, file.Checksum), revision, now);
        jobs.RemoveJob(intent);
        await articles.SaveAsync(ct);
        metrics.RecordUpload(file.SizeBytes);
        return article;
    }

    public async Task<Article> RemoveAsync(Guid id, Guid mediaId, long revision, CancellationToken ct)
    {
        var article = await GetForEditAsync(id, ct);
        var now = time.GetUtcNow();
        var attachment = article.RemoveAttachment(mediaId, revision, now);
        jobs.Enqueue(new CleanupJob(attachment.ObjectKey, now));
        await articles.SaveAsync(ct);
        return article;
    }

    public async Task<Article> EditAsync(Guid id, long revision, Guid? cover, IReadOnlyList<AttachmentEdit> edits,
        CancellationToken ct)
    {
        var article = await GetForEditAsync(id, ct);
        article.SetMedia(revision, cover, edits, time.GetUtcNow());
        await articles.SaveAsync(ct);
        return article;
    }

    public async Task<MediaLink> ResolveAsync(Guid id, Guid mediaId, bool publicOnly, CancellationToken ct)
    {
        var article = await articles.ReadAsync(id, publicOnly, ct) ?? throw new NewsException(NewsError.NotFound);
        var attachment = article.Attachments.Find(x => x.Id == mediaId) ?? throw new NewsException(NewsError.NotFound);
        // A changed revision invalidates old cache keys, after the database visibility check.
        var cacheKey = $"news:media:{mediaId:N}:{(publicOnly ? "public" : "admin")}:{article.Revision}";
        var url = await cache.ReadAsync(cacheKey, ct);
        if (url is null)
        {
            url = await objects.SignReadAsync(attachment.ObjectKey, ct);
            await cache.StoreAsync(cacheKey, url, ct);
        }
        return new(attachment, url);
    }

    private async Task<Article> GetForEditAsync(Guid id, CancellationToken ct) =>
        await articles.LoadForEditAsync(id, ct) ?? throw new NewsException(NewsError.NotFound);
}
