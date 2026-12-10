using News.Domain;

namespace News.Application;

public interface INewsStore
{
    Task<Article?> ReadAsync(Guid id, bool publicOnly, CancellationToken ct);
    Task<Article?> LoadForEditAsync(Guid id, CancellationToken ct);
    Task<IReadOnlyList<Article>> ListAsync(NewsQuery query, CancellationToken ct);
    void Add(Article article);
    Task SaveAsync(CancellationToken ct);
}
