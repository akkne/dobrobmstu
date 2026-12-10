namespace Routing.Application;

internal sealed record RouteResult(Guid RevisionId, decimal DistanceMeters, long DurationSeconds,
    RouteSegment[] Segments, RouteInstruction[] Steps);
