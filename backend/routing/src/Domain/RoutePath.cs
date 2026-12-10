namespace Routing.Domain;

internal sealed record RoutePath(RouteNode Start, RouteEdge[] Edges);
