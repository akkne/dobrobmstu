using AiContext.Storage;

namespace AiContext.Search;

public interface ISearchIndex
{
    Task WriteAsync(Projection projection, CancellationToken ct);
    Task<IReadOnlyList<Candidate>> SearchAsync(string query, CancellationToken ct);
}
