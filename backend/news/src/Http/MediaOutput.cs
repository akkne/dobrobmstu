using News.Domain;

namespace News.Http;

internal sealed record MediaOutput(Guid Id, string DisplayName, string MediaType, long SizeBytes,
    string? AltText, int SortOrder, string Url)
{
    internal static IReadOnlyList<MediaOutput> From(Article article, bool publicOnly)
    {
        var path = publicOnly ? "/api/v1/news" : "/api/v1/admin/news";
        return article.Attachments.OrderBy(x => x.SortOrder).ThenBy(x => x.Id).Select(x =>
            new MediaOutput(x.Id, x.DisplayName, x.MediaType, x.SizeBytes, x.AltText, x.SortOrder,
                $"{path}/{article.Id:D}/attachments/{x.Id:D}")).ToArray();
    }
}
