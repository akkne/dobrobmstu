namespace LiveLectures;

public interface IChatBarrier
{
    Task ApplyAsync(Guid roomId, long revision, bool closed, CancellationToken cancellationToken);
}
