using News.Domain;

namespace News.Http;

internal sealed record AdminNews(Guid Id, string Title, string Body, string Status, Guid AuthorId,
    DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, DateTimeOffset? PublishedAt, long Revision, Guid? CoverAttachmentId, IReadOnlyList<MediaOutput> Attachments)
{
    public static AdminNews From(Article article) =>
        new(article.Id, article.Title, article.Body, article.Status == NewsStatus.Published ? "published" : "draft",
            article.AuthorId, article.CreatedAt, article.UpdatedAt, article.PublishedAt, article.Revision, article.CoverAttachmentId, MediaOutput.From(article, false));
}
