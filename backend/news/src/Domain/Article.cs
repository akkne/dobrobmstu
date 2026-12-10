namespace News.Domain;

public sealed class Article
{
    public const int TitleLimit = 200;
    public const int BodyLimit = 100_000;

    private Article() { }

    public Guid Id { get; private set; }
    public Guid AuthorId { get; private set; }
    public string Title { get; private set; } = string.Empty;
    public string Body { get; private set; } = string.Empty;
    public NewsStatus Status { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset UpdatedAt { get; private set; }
    public DateTimeOffset? PublishedAt { get; private set; }
    public DateTimeOffset? DeletedAt { get; private set; }
    public long Revision { get; private set; }
    public Guid? CoverAttachmentId { get; private set; }
    public List<Attachment> Attachments { get; private set; } = [];

    public static Article Create(Guid id, Guid authorId, string title, string body, NewsStatus status, DateTimeOffset now)
    {
        if (id == Guid.Empty || authorId == Guid.Empty)
            throw new NewsException(NewsError.InvalidInput);

        var article = new Article { Id = id, AuthorId = authorId, CreatedAt = now, Revision = 1 };
        article.SetContent(title, body, status, now);
        return article;
    }

    public void Revise(long revision, string? title, string? body, NewsStatus? status, DateTimeOffset now)
    {
        RequireRevision(revision);
        if (title is null && body is null && status is null)
            throw new NewsException(NewsError.InvalidInput);

        SetContent(title ?? Title, body ?? Body, status ?? Status, now);
        Revision++;
    }

    public void Delete(long revision, DateTimeOffset now)
    {
        RequireRevision(revision);
        DeletedAt = UpdatedAt = now;
        CoverAttachmentId = null;
        Revision++;
    }

    public void AddAttachment(Attachment attachment, long revision, DateTimeOffset now)
    {
        RequireRevision(revision);
        if (attachment.NewsId != Id)
            throw new NewsException(NewsError.InvalidInput);
        Attachments.Add(attachment);
        UpdatedAt = now;
        Revision++;
    }

    public Attachment RemoveAttachment(Guid id, long revision, DateTimeOffset now)
    {
        RequireRevision(revision);
        var attachment = Attachments.Find(x => x.Id == id) ?? throw new NewsException(NewsError.NotFound);
        if (Body.Contains($"attachment:{id:D}", StringComparison.OrdinalIgnoreCase))
            throw new NewsException(NewsError.AttachmentInUse);
        Attachments.Remove(attachment);
        if (CoverAttachmentId == id)
            CoverAttachmentId = null;
        UpdatedAt = now;
        Revision++;
        return attachment;
    }

    public void SetMedia(long revision, Guid? cover, IReadOnlyList<AttachmentEdit> edits, DateTimeOffset now)
    {
        RequireRevision(revision);
        if (cover is { } id && !Attachments.Any(x => x.Id == id && x.MediaType.StartsWith("image/", StringComparison.Ordinal)))
            throw new NewsException(NewsError.InvalidInput);
        if (edits.Count != Attachments.Count || edits.Select(x => x.Id).Distinct().Count() != edits.Count)
            throw new NewsException(NewsError.InvalidInput);
        var existing = Attachments.ToDictionary(x => x.Id);
        if (edits.Any(x => !existing.ContainsKey(x.Id) || x.AltText?.Length > 500 || x.AltText?.Contains('\0') == true))
            throw new NewsException(NewsError.InvalidInput);

        for (var index = 0; index < edits.Count; index++)
            existing[edits[index].Id].Describe(index, edits[index].AltText);

        CoverAttachmentId = cover;
        UpdatedAt = now;
        Revision++;
    }

    public void RequireRevision(long revision)
    {
        if (DeletedAt is not null)
            throw new NewsException(NewsError.NotFound);
        if (revision <= 0)
            throw new NewsException(NewsError.InvalidInput);
        if (revision != Revision)
            throw new NewsException(NewsError.ConcurrentUpdate);
    }

    private void SetContent(string title, string body, NewsStatus status, DateTimeOffset now)
    {
        title = title.Trim();
        if (title.Length is 0 or > TitleLimit || title.Any(char.IsControl) ||
            body.Length > BodyLimit || body.Contains('\0') ||
            status is not (NewsStatus.Draft or NewsStatus.Published) ||
            status == NewsStatus.Published && string.IsNullOrWhiteSpace(body))
            throw new NewsException(NewsError.InvalidInput);

        PublishedAt = status == NewsStatus.Draft ? null : PublishedAt ?? now;
        Title = title;
        Body = body;
        Status = status;
        UpdatedAt = now;
    }
}
