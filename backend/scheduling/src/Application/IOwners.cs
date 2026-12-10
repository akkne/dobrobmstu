using Scheduling.Infrastructure;

namespace Scheduling.Application;

public interface IOwners
{
    Task<Actor> IdentifyAsync(CancellationToken ct);
    Task<GroupAccess> AccessAsync(string id, CancellationToken ct);
    Task CheckGroupAsync(string id, CancellationToken ct);
    Task<string?> GroupNameAsync(string id, CancellationToken ct);
    Task<RoomCard> RoomAsync(string id, CancellationToken ct);
}
