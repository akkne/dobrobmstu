namespace Routing.Application;

internal sealed record PlaceFilter(Guid? BuildingId, Guid? FloorId, string? Query, string? Cursor, int Limit);
