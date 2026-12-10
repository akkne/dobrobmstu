namespace Routing.Application;

internal sealed record PlaceSummary(Guid Id, string Kind, Guid BuildingId, Guid FloorId, string Code,
    Localized Name, string? DirectoryRoomId, bool IsDefaultEntrance, bool CanRoute);
