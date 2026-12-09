using AiContext.Search;
using AiContext.Storage;

namespace AiContext.Tests;

internal sealed class IndexDouble : ISearchIndex
{
    public Func<Projection, Task> OnWrite { get; set; } = _ => Task.CompletedTask;
    public IReadOnlyList<Candidate> Candidates { get; set; } = [];
    public Task WriteAsync(Projection projection, CancellationToken ct) => OnWrite(projection);
    public Task<IReadOnlyList<Candidate>> SearchAsync(string query, CancellationToken ct) => Task.FromResult(Candidates);
}
