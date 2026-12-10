namespace Routing.Application;

internal sealed record BuildingSummary(Guid Id, string Code, string Kind, string? ZoneCode, Localized Name,
    Localized? Address, bool HasRoutes, PlaceSummary? MainEntrance, FloorSummary[] Floors);
