namespace Routing.Domain;

internal static class RoutingRules
{
    internal static string Normalize(string value) => value.Trim().Normalize().ToUpperInvariant();

    internal static void Validate(RoutingData data)
    {
        var sources = Index(data.Sources);
        var buildings = Index(data.Buildings);
        var floors = Index(data.Floors);
        var maps = Index(data.Maps);
        var places = Index(data.Places);
        var nodes = Index(data.Nodes);
        Index(data.Features);
        Index(data.Edges);

        foreach (var source in sources.Values)
        {
            Require(source.Kind is "official_document" or "field_survey" or "timetable" &&
                Text(source.Reference, 2048), $"Invalid source {source.Id}.");
        }
        foreach (var building in buildings.Values)
        {
            Require(building.Kind is "academic" or "public" or "residence" or "sport" or "other" &&
                Text(building.Code) && Text(building.NameRu) && Text(building.NameEn) &&
                (building.ZoneCode is null || Text(building.ZoneCode, 32)) &&
                (building.AddressRu is null && building.AddressEn is null ||
                    Text(building.AddressRu, 512) && Text(building.AddressEn, 512)) &&
                sources.ContainsKey(building.SourceId), $"Invalid building {building.Id}.");
        }
        Unique(data.Buildings.Select(building => Normalize(building.Code)), "Building codes");
        foreach (var floor in floors.Values)
        {
            Require(buildings.ContainsKey(floor.BuildingId) && Text(floor.Code) && Text(floor.LabelRu) &&
                Text(floor.LabelEn) && sources.ContainsKey(floor.SourceId), $"Invalid floor {floor.Id}.");
        }
        Unique(data.Floors.Select(floor => (floor.BuildingId, Normalize(floor.Code))), "Floor codes");
        Unique(data.Floors.Select(floor => (floor.BuildingId, floor.SortOrder)), "Floor order");

        foreach (var map in maps.Values)
        {
            Require((map.Kind == "campus" && map.FloorId is null ||
                map.Kind == "floor" && map.FloorId is Guid floorId && floors.ContainsKey(floorId)) &&
                map.Quality is "verified" or "schematic" && map.Width is > 0 and <= 100000 &&
                map.Height is > 0 and <= 100000 && sources.TryGetValue(map.SourceId, out var source) &&
                (map.Quality != "verified" || Verified(source)), $"Invalid map {map.Id}.");
        }
        Unique(data.Maps.Select(map => map.FloorId), "Maps per scope");

        foreach (var place in places.Values)
        {
            Require(floors.ContainsKey(place.FloorId) && place.Kind is "room" or "entrance" &&
                Text(place.Code) && Text(place.NameRu) && Text(place.NameEn) &&
                (!place.IsDefaultEntrance || place.Kind == "entrance") &&
                (place.DirectoryRoomId is null || place.Kind == "room" && Text(place.DirectoryRoomId)) &&
                sources.ContainsKey(place.SourceId), $"Invalid place {place.Id}.");
            place.CodeNormalized = Normalize(place.Code);
        }
        Unique(data.Places.Select(place => (place.FloorId, place.Kind, place.CodeNormalized)), "Place codes");
        Unique(data.Places.Where(place => place.IsDefaultEntrance).Select(place => floors[place.FloorId].BuildingId), "Main entrances");
        Unique(data.Places.Select(place => place.DirectoryRoomId).OfType<string>(), "Directory room IDs");

        foreach (var feature in data.Features)
        {
            var map = Reference(maps, feature.MapViewId, "feature map");
            Require(sources.ContainsKey(feature.SourceId) && Geometry.Fits(feature.Geometry, map) &&
                (feature.LabelX is null && feature.LabelY is null ||
                feature.LabelX is decimal x && feature.LabelY is decimal y && Geometry.Fits(x, y, map)),
                $"Invalid feature {feature.Id}.");
            var matches = feature.Kind switch
            {
                "building" => map.Kind == "campus" && feature.PlaceId is null &&
                    feature.BuildingId is Guid id && buildings.ContainsKey(id),
                "room" or "entrance" => feature.BuildingId is null && feature.PlaceId is Guid id &&
                    places.TryGetValue(id, out var place) && place.Kind == feature.Kind && place.FloorId == map.FloorId,
                "outline" or "wall" or "corridor" or "stairs" or "elevator" =>
                    feature.BuildingId is null && feature.PlaceId is null,
                _ => false
            };
            Require(matches, $"Invalid feature link {feature.Id}.");
        }

        foreach (var node in nodes.Values)
        {
            var map = Reference(maps, node.MapViewId, "node map");
            Require(sources.ContainsKey(node.SourceId) && Geometry.Fits(node.X, node.Y, map) &&
                node.Kind is "waypoint" or "door" or "entrance" or "stairs" or "elevator" &&
                (node.Kind is "stairs" or "elevator" ? map.Kind == "floor" && Text(node.ConnectorCode) : node.ConnectorCode is null),
                $"Invalid node {node.Id}.");
        }

        Unique(data.PlaceNodes.Select(link => (link.PlaceId, link.NodeId)), "Place-node links");
        foreach (var link in data.PlaceNodes)
        {
            var place = Reference(places, link.PlaceId, "linked place");
            var node = Reference(nodes, link.NodeId, "linked node");
            Require(maps[node.MapViewId].FloorId == place.FloorId &&
                node.Kind == (place.Kind == "room" ? "door" : "entrance"), $"Invalid link for place {place.Id}.");
        }

        var linkedEntrances = data.PlaceNodes.Where(link => places[link.PlaceId].Kind == "entrance")
            .Select(link => link.NodeId).ToHashSet();
        foreach (var edge in data.Edges)
        {
            var from = Reference(nodes, edge.FromNodeId, "edge origin");
            var to = Reference(nodes, edge.ToNodeId, "edge destination");
            var fromMap = maps[from.MapViewId];
            var toMap = maps[to.MapViewId];
            var source = Reference(sources, edge.SourceId, "edge source");
            Require(from.Id != to.Id && edge.DistanceM is >= 0 and <= 100000 && edge.DurationS is > 0 and <= 86400 &&
                edge.Access is "allowed" or "closed" or "restricted" && edge.StepFree is "yes" or "no" or "unknown" &&
                (edge.Mode != "stairs" || edge.StepFree == "no"), $"Invalid edge {edge.Id}.");
            Require(edge.Access != "allowed" || fromMap.Quality == "verified" && toMap.Quality == "verified" &&
                Verified(source) && Verified(sources[from.SourceId]) && Verified(sources[to.SourceId]),
                $"Allowed edge {edge.Id} requires verified sources and maps.");

            if (fromMap.Id == toMap.Id)
            {
                Require(edge.Mode is "walk" or "ramp" or "door" && EdgeGeometry(edge, from, to, fromMap),
                    $"Invalid line for edge {edge.Id}.");
                continue;
            }

            var fromFloor = fromMap.FloorId is Guid fromFloorId ? floors[fromFloorId] : null;
            var toFloor = toMap.FloorId is Guid toFloorId ? floors[toFloorId] : null;
            var validTransition = edge.Mode switch
            {
                "stairs" or "elevator" => fromFloor is not null && toFloor is not null &&
                    fromFloor.BuildingId == toFloor.BuildingId && from.Kind == edge.Mode && to.Kind == edge.Mode &&
                    from.ConnectorCode == to.ConnectorCode,
                "entrance" => (fromFloor is null && toFloor is not null && linkedEntrances.Contains(to.Id)) ||
                    (toFloor is null && fromFloor is not null && linkedEntrances.Contains(from.Id)),
                "passage" => fromFloor is not null && toFloor is not null && fromFloor.BuildingId != toFloor.BuildingId,
                _ => false
            };
            Require(edge.Geometry is null && validTransition, $"Invalid transition for edge {edge.Id}.");
        }
    }

    internal static bool Text(string? value, int limit = 180) =>
        !string.IsNullOrWhiteSpace(value) && value.Length <= limit && !value.Contains('\0');

    private static bool Verified(Source source) => source.VerifiedAt.HasValue && source.Kind is "official_document" or "field_survey";

    private static bool EdgeGeometry(RouteEdge edge, RouteNode from, RouteNode to, MapView map)
    {
        if (edge.Geometry is not { } geometry || !Geometry.Fits(geometry, map) ||
            geometry.GetProperty("type").GetString() != "line")
            return false;
        var points = Geometry.Line(geometry);
        return points[0] == new RoutePoint(from.X, from.Y) && points[^1] == new RoutePoint(to.X, to.Y);
    }

    private static Dictionary<Guid, T> Index<T>(IEnumerable<T> rows) where T : class, IRevisionRow
    {
        var result = new Dictionary<Guid, T>();
        foreach (var row in rows)
            Require(row is not null && row.Id != Guid.Empty && result.TryAdd(row.Id, row), $"Invalid or duplicate {typeof(T).Name} ID.");
        return result;
    }

    private static T Reference<T>(Dictionary<Guid, T> rows, Guid id, string field) =>
        rows.TryGetValue(id, out var row) ? row : throw Invalid($"Unknown {field}: {id}.");

    private static void Unique<T>(IEnumerable<T> values, string field) =>
        Require(values.Distinct().Count() == values.Count(), $"{field} must be unique.");

    internal static RoutingFailure Invalid(string message) => new(400, "invalid_request", message);

    private static void Require(bool valid, string message)
    {
        if (!valid)
            throw Invalid(message);
    }
}
