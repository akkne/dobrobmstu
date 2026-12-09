namespace LiveLectures;

public interface IRoomAccess
{
    Task<RoomAccess> RequireAsync(HttpContext context, Guid roomId, CancellationToken cancellationToken);
}
