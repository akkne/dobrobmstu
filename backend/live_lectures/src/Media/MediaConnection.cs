namespace LiveLectures.Media;

internal sealed class MediaConnection(RoomAccess owner, JanusSession session, DateTimeOffset expires)
{
    internal RoomAccess Owner { get; } = owner;
    internal JanusSession Session { get; } = session;
    internal DateTimeOffset LastKeepAlive { get; set; }
    internal DateTimeOffset Expires { get; set; } = expires;
    internal object? Reservation { get; set; }
    internal AudioDescription? Submitted { get; set; }
    internal object? Negotiation { get; set; }
}
