using System.Security.Cryptography;
using System.Text;
using Routing.Domain;

namespace Routing.Application;

internal sealed class RoutingQueries(IRoutingStore store, RoutingSnapshotCache snapshots)
{
    internal Task<CampusSummary[]> CampusesAsync(CancellationToken cancellation) => store.PublishedAsync(cancellation);

    internal async Task<CampusOverview> CampusAsync(Guid campusId, Guid? revisionId, CancellationToken cancellation)
    {
        var (campus, revision, data) = await SnapshotAsync(campusId, revisionId, cancellation);
        var routeable = RouteablePlaces(data);
        var floors = data.Floors.ToLookup(row => row.BuildingId);
        var maps = data.Maps.Where(map => map.FloorId.HasValue).ToDictionary(map => map.FloorId!.Value);
        var floorById = data.Floors.ToDictionary(row => row.Id);
        var entrances = data.Places.Where(place => place.IsDefaultEntrance)
            .ToDictionary(place => floorById[place.FloorId].BuildingId);
        var activeFloors = data.Places.Where(place => routeable.Contains(place.Id)).Select(place => place.FloorId).ToHashSet();
        var buildings = data.Buildings.OrderBy(row => row.Code, StringComparer.Ordinal).Select(row =>
            new BuildingSummary(row.Id, row.Code, row.Kind, row.ZoneCode, new(row.NameRu, row.NameEn),
                row.AddressRu is not null && row.AddressEn is not null ? new(row.AddressRu, row.AddressEn) : null,
                floors[row.Id].Any(floor => activeFloors.Contains(floor.Id)),
                entrances.TryGetValue(row.Id, out var entrance) ? Summarize(entrance, row.Id, routeable) : null,
                floors[row.Id].OrderBy(floor => floor.SortOrder).Select(floor => new FloorSummary(
                    floor.Id, floor.Code, new(floor.LabelRu, floor.LabelEn), maps.GetValueOrDefault(floor.Id)?.Id)).ToArray()));
        return new(campus.Id, campus.Slug, new(revision.NameRu, revision.NameEn), revision.Id,
            data.Maps.FirstOrDefault(map => map.Kind == "campus")?.Id, buildings.ToArray());
    }

    internal async Task<MapContent> MapAsync(Guid campusId, Guid revisionId, Guid mapId, CancellationToken cancellation)
    {
        var (_, revision, data) = await SnapshotAsync(campusId, revisionId, cancellation);
        var map = data.Maps.FirstOrDefault(row => row.Id == mapId) ?? throw NotFound();
        var places = data.Places.ToDictionary(row => row.Id);
        var buildings = data.Buildings.ToDictionary(row => row.Id);
        var floors = data.Floors.ToDictionary(row => row.Id);
        var routeable = RouteablePlaces(data);
        var features = data.Features.Where(row => row.MapViewId == mapId)
            .OrderBy(row => row.Kind is "outline" ? 0 : row.Kind is "corridor" or "wall" ? 1 : 2).ThenBy(row => row.Id)
            .Select(row =>
            {
                Localized? label = null;
                PlaceSummary? summary = null;
                if (row.PlaceId is Guid placeId)
                {
                    var place = places[placeId];
                    label = new(place.Code, place.Code);
                    summary = Summarize(place, floors[place.FloorId].BuildingId, routeable);
                }
                else if (row.BuildingId is Guid buildingId)
                {
                    var building = buildings[buildingId];
                    label = new(building.Code, building.Code);
                }
                RoutePoint? point = row.LabelX is decimal x && row.LabelY is decimal y ? new(x, y) : null;
                return new FeatureContent(row.Id, row.Kind, row.Geometry, row.BuildingId, row.PlaceId, label, point, summary);
            });
        return new(map.Id, revision.Id, map.Kind, map.FloorId, map.Quality, map.Width, map.Height, features.ToArray());
    }

    internal async Task<PlacePage> PlacesAsync(Guid campusId, Guid revisionId, PlaceFilter filter, CancellationToken cancellation)
    {
        if (filter.Limit is < 1 or > 100 || filter.Query is { Length: > 180 })
            throw RoutingRules.Invalid("Invalid search text or page size.");
        var query = RoutingRules.Normalize(filter.Query ?? "");
        var scope = $"{revisionId:D}/{filter.BuildingId}/{filter.FloorId}/{query}";
        var fingerprint = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(scope)))[..16];
        var offset = ReadOffset(filter.Cursor, fingerprint);
        var (_, revision, data) = await SnapshotAsync(campusId, revisionId, cancellation);
        var floors = data.Floors.ToDictionary(row => row.Id);
        if (filter.BuildingId is Guid building && !data.Buildings.Any(row => row.Id == building) ||
            filter.FloorId is Guid floor && (!floors.TryGetValue(floor, out var item) ||
                filter.BuildingId.HasValue && item.BuildingId != filter.BuildingId))
            throw NotFound();

        var routeable = RouteablePlaces(data);
        var matches = data.Places.Where(place =>
            (!filter.FloorId.HasValue || place.FloorId == filter.FloorId) &&
            (!filter.BuildingId.HasValue || floors[place.FloorId].BuildingId == filter.BuildingId) &&
            (query.Length == 0 || place.CodeNormalized.Contains(query, StringComparison.Ordinal) ||
                RoutingRules.Normalize(place.NameRu).Contains(query, StringComparison.Ordinal) ||
                RoutingRules.Normalize(place.NameEn).Contains(query, StringComparison.Ordinal)))
            .OrderBy(place => place.CodeNormalized, StringComparer.Ordinal).ThenBy(place => place.Id)
            .Skip(offset).Take(filter.Limit + 1).ToArray();
        return new(revision.Id, matches.Take(filter.Limit).Select(place => Summarize(place, floors[place.FloorId].BuildingId, routeable)).ToArray(),
            matches.Length > filter.Limit ? $"{offset + filter.Limit}.{fingerprint}" : null);
    }

    internal async Task<RouteResult> RouteAsync(Guid campusId, Guid revisionId, Guid fromId, Guid toId,
        string? profile, CancellationToken cancellation)
    {
        if (profile is not ("standard" or "step_free") || fromId == Guid.Empty || toId == Guid.Empty)
            throw RoutingRules.Invalid("Provide two place IDs and a supported profile.");
        var (_, revision, data) = await SnapshotAsync(campusId, revisionId, cancellation);
        var from = data.Places.FirstOrDefault(place => place.Id == fromId) ?? throw NotFound();
        var to = data.Places.FirstOrDefault(place => place.Id == toId) ?? throw NotFound();
        var path = RouteFinder.Find(data, from.Id, to.Id, profile == "step_free")
            ?? throw new RoutingFailure(422, "route_unavailable", "No published path in the requested profile.");
        return RouteProjection.Build(revision.Id, data, path, from, to);
    }

    private async Task<(Campus, MapRevision, RoutingData)> SnapshotAsync(
        Guid campusId, Guid? requestedRevision, CancellationToken cancellation)
    {
        var campus = await store.CampusAsync(campusId, cancellation);
        if (campus?.ActiveRevisionId is not Guid active)
            throw NotFound();
        if (requestedRevision.HasValue && requestedRevision != active)
            throw new RoutingFailure(409, "map_revision_changed", "Reload the active map revision.", active);
        var revision = await store.RevisionAsync(campusId, active, cancellation) ?? throw NotFound();
        return (campus, revision, await snapshots.ReadAsync(active, store, cancellation));
    }

    private static PlaceSummary Summarize(Place place, Guid buildingId, HashSet<Guid> routeable) =>
        new(place.Id, place.Kind, buildingId, place.FloorId, place.Code, new(place.NameRu, place.NameEn),
            place.DirectoryRoomId, place.IsDefaultEntrance, routeable.Contains(place.Id));

    private static HashSet<Guid> RouteablePlaces(RoutingData data)
    {
        var nodes = data.Edges.Where(edge => RouteFinder.Allowed(edge, false))
            .SelectMany(edge => new[] { edge.FromNodeId, edge.ToNodeId }).ToHashSet();
        return data.PlaceNodes.Where(link => nodes.Contains(link.NodeId)).Select(link => link.PlaceId).ToHashSet();
    }

    private static int ReadOffset(string? cursor, string fingerprint)
    {
        if (cursor is null)
            return 0;
        var separator = cursor.IndexOf('.');
        if (separator <= 0 || !cursor.AsSpan(separator + 1).SequenceEqual(fingerprint) ||
            !int.TryParse(cursor.AsSpan(0, separator), out var offset) || offset < 1 || offset > int.MaxValue - 100)
            throw RoutingRules.Invalid("Invalid search cursor.");
        return offset;
    }

    private static RoutingFailure NotFound() => new(404, "routing_object_not_found", "Campus or object was not found.");
}
