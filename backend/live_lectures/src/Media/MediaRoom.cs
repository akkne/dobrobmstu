namespace LiveLectures.Media;

internal sealed class MediaRoom
{
    internal SemaphoreSlim Gate { get; } = new(1, 1);
    internal Dictionary<Guid, MediaConnection> Connections { get; } = [];
    internal Dictionary<Guid, DateTimeOffset> Closed { get; } = [];
    internal long Number { get; set; }
    internal long Feed { get; set; }
    internal bool Retired { get; set; }
}
