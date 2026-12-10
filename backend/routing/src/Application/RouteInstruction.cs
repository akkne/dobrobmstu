namespace Routing.Application;

internal sealed record RouteInstruction(string Kind, Guid MapId, int? SegmentIndex,
    Localized? Place = null, Guid? TargetMapId = null, Localized? TargetFloor = null);
