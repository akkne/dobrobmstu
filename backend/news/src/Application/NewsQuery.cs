using News.Domain;

namespace News.Application;

public sealed record NewsQuery(bool PublicOnly, NewsStatus? Status, int Limit, ArticleCursor? After);
