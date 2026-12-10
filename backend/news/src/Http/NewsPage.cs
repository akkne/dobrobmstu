namespace News.Http;

internal sealed record NewsPage<T>(IReadOnlyList<T> Items, string? NextCursor);
