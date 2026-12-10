using News.Domain;

namespace News.Application;

public interface IMediaStore
{
    void Enqueue(CleanupJob job);
    void RemoveJob(CleanupJob job);
    Task<CleanupClaim?> ClaimAsync(DateTimeOffset now, CancellationToken ct);
    Task CompleteAsync(CleanupClaim claim, string? error, DateTimeOffset retry, CancellationToken ct);
    Task<int> PendingAsync(CancellationToken ct);
}
