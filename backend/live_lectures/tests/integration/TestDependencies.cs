using System.Collections.Concurrent;

namespace LiveLectures.Tests;

public sealed class TestDependencies : IMediaControl, IChatBarrier
{
    private readonly ConcurrentDictionary<Guid, long> revisions = new();
    private int recoveries;
    public int RecoveryCount => Volatile.Read(ref recoveries);
    public bool BlockChat { get; set; }
    public Task ApplyAsync(Guid roomId, long revision, bool closed, CancellationToken cancellationToken)
    {
        if (BlockChat) throw new TimeoutException();
        revisions.AddOrUpdate(roomId, revision, (_, previous) => revision >= previous && revision <= previous + 1
            ? revision : throw new InvalidOperationException("Revision gap"));
        return Task.CompletedTask;
    }
    public Task CloseAsync(Guid roomId, Guid? admissionId, CancellationToken cancellationToken) => Task.CompletedTask;
    public Task RecoverAsync(CancellationToken cancellationToken)
    {
        Interlocked.Increment(ref recoveries);
        return Task.CompletedTask;
    }
    public Task<IReadOnlySet<Guid>> ConnectedAdmissionsAsync(Guid roomId, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlySet<Guid>>(new HashSet<Guid>());
}
