using Routing.Domain;

namespace Routing.Application;

internal static class RouteProjection
{
    internal static RouteResult Build(Guid revision, RoutingData data, RoutePath path, Place from, Place to)
    {
        var segments = new List<RouteSegment>();
        var steps = new List<RouteInstruction>();
        var fromName = new Localized(from.NameRu, from.NameEn);
        var toName = new Localized(to.NameRu, to.NameEn);
        if (path.Edges.Length == 0)
            return new(revision, 0, 0, [], [new("arrive", path.Start.MapViewId, null, toName)]);

        var nodes = data.Nodes.ToDictionary(node => node.Id);
        var maps = data.Maps.ToDictionary(map => map.Id);
        var floors = data.Floors.ToDictionary(floor => floor.Id);
        steps.Add(new("start", path.Start.MapViewId, 0, fromName));
        var current = path.Start;
        var line = new List<RoutePoint>();

        foreach (var edge in path.Edges)
        {
            var next = nodes[edge.ToNodeId];
            if (edge.Geometry is { } geometry)
            {
                var points = Geometry.Line(geometry);
                line.AddRange(line.Count == 0 ? points : points.Skip(1));
            }
            else
            {
                FlushLine(current.MapViewId, line, segments, steps);
                var target = maps[next.MapViewId].FloorId is Guid floorId ? floors[floorId] : null;
                steps.Add(new(edge.Mode, current.MapViewId, segments.Count, TargetMapId: next.MapViewId,
                    TargetFloor: target is null ? null : new(target.LabelRu, target.LabelEn)));
                segments.Add(new("transition", Mode: edge.Mode, From: Endpoint(current), To: Endpoint(next)));
            }
            current = next;
        }
        FlushLine(current.MapViewId, line, segments, steps);
        steps.Add(new("arrive", current.MapViewId, segments.Count - 1, toName));
        return new(revision, path.Edges.Sum(edge => edge.DistanceM), path.Edges.Sum(edge => (long)edge.DurationS),
            segments.ToArray(), steps.ToArray());
    }

    private static void FlushLine(Guid mapId, List<RoutePoint> line, List<RouteSegment> segments, List<RouteInstruction> steps)
    {
        if (line.Count == 0)
            return;
        steps.Add(new("continue", mapId, segments.Count));
        segments.Add(new("line", mapId, line.ToArray()));
        line.Clear();
    }

    private static RouteEndpoint Endpoint(RouteNode node) => new(node.MapViewId, node.X, node.Y);
}
