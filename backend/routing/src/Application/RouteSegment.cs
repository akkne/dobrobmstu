using Routing.Domain;

namespace Routing.Application;

internal sealed record RouteSegment(string Kind, Guid? MapId = null, IReadOnlyList<RoutePoint>? Points = null,
    string? Mode = null, RouteEndpoint? From = null, RouteEndpoint? To = null);
