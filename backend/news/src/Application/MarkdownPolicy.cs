using Markdig;
using Markdig.Syntax;
using Markdig.Syntax.Inlines;
using News.Domain;

namespace News.Application;

internal static class MarkdownPolicy
{
    internal static void Validate(string body, IReadOnlyList<Attachment> media)
    {
        if (body.Length > Article.BodyLimit)
            throw new NewsException(NewsError.InvalidInput);
        foreach (var node in Markdown.Parse(body).Descendants())
        {
            switch (node)
            {
                case HtmlBlock or HtmlInline:
                    throw new NewsException(NewsError.InvalidInput);
                case LinkInline { Url: { } url } link:
                    ValidateUrl(url, link.IsImage, media);
                    break;
                case AutolinkInline autolink:
                    ValidateUrl(autolink.IsEmail ? $"mailto:{autolink.Url}" : autolink.Url, false, media);
                    break;
            }
        }
    }

    private static void ValidateUrl(string url, bool image, IReadOnlyList<Attachment> media)
    {
        if (url.StartsWith("attachment:", StringComparison.OrdinalIgnoreCase) &&
            Guid.TryParseExact(url.AsSpan(11), "D", out var id) &&
            media.Any(x => x.Id == id && (!image || x.MediaType.StartsWith("image/", StringComparison.Ordinal))))
            return;

        if (!image && Uri.TryCreate(url, UriKind.Absolute, out var address) &&
            address.Scheme is "http" or "https" or "mailto" && address.UserInfo.Length == 0)
            return;

        throw new NewsException(NewsError.InvalidInput);
    }
}
