using News.Domain;

namespace News.Http;

internal sealed record PublicNews(Guid Id, string Title, string Body, DateTimeOffset PublishedAt)
{
    public static PublicNews From(Article article) =>
        new(article.Id, article.Title, article.Body, article.PublishedAt!.Value);
}
