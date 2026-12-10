using Routing.Domain;

namespace Routing.Application;

internal sealed record MapPackage(int SchemaVersion, Guid CampusId, Guid? BaseRevisionId, Guid ImportId,
    string? Slug, string? NameRu, string? NameEn, Changes<Source, Guid>? Sources, Changes<Building, Guid>? Buildings,
    Changes<Floor, Guid>? Floors, Changes<MapView, Guid>? Maps, Changes<Place, Guid>? Places,
    Changes<MapFeature, Guid>? Features, Changes<RouteNode, Guid>? Nodes, Changes<PlaceNode, PlaceNode>? PlaceNodes,
    Changes<RouteEdge, Guid>? Edges)
{
    internal RoutingData Apply(RoutingData basis) => new(
        Merge(basis.Sources, Sources, row => row.Id, key => key, "sources")
        .Select(source => source with { VerifiedAt = source.VerifiedAt?.ToUniversalTime() }).ToArray(),
        Merge(basis.Buildings, Buildings, row => row.Id, key => key, "buildings"),
        Merge(basis.Floors, Floors, row => row.Id, key => key, "floors"),
        Merge(basis.Maps, Maps, row => row.Id, key => key, "maps"),
        Merge(basis.Places, Places, row => row.Id, key => key, "places"),
        Merge(basis.Features, Features, row => row.Id, key => key, "features"),
        Merge(basis.Nodes, Nodes, row => row.Id, key => key, "nodes"),
        Merge(basis.PlaceNodes, PlaceNodes, LinkKey, LinkKey, "placeNodes"),
        Merge(basis.Edges, Edges, row => row.Id, key => key, "edges"));

    private static (Guid, Guid) LinkKey(PlaceNode row) => (row.PlaceId, row.NodeId);

    private static TRow[] Merge<TRow, TRemoval, TKey>(
        TRow[] basis, Changes<TRow, TRemoval>? changes, Func<TRow, TKey> rowKey,
        Func<TRemoval, TKey> removalKey, string section) where TKey : notnull
    {
        if (changes is null)
            return basis;

        var rows = basis.ToDictionary(rowKey);
        var changed = new HashSet<TKey>();
        foreach (var removal in changes.Remove ?? [])
        {
            if (removal is null || !changed.Add(removalKey(removal)) || !rows.Remove(removalKey(removal)))
                throw RoutingRules.Invalid($"Invalid removal in {section}.");
        }
        foreach (var row in changes.Upsert ?? [])
        {
            if (row is null || !changed.Add(rowKey(row)))
                throw RoutingRules.Invalid($"Invalid upsert in {section}.");
            rows[rowKey(row)] = row;
        }
        return rows.Values.ToArray();
    }
}
