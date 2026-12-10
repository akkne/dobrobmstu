namespace Routing.Domain;

internal sealed record RoutingData(
    Source[] Sources, Building[] Buildings, Floor[] Floors, MapView[] Maps, Place[] Places,
    MapFeature[] Features, RouteNode[] Nodes, PlaceNode[] PlaceNodes, RouteEdge[] Edges)
{
    internal static RoutingData Empty { get; } = new([], [], [], [], [], [], [], [], []);
}
