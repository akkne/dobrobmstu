using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Routing.Domain;

namespace Routing.Infrastructure;

internal sealed class RoutingDb(DbContextOptions<RoutingDb> options) : DbContext(options)
{
    internal DbSet<Campus> Campuses => Set<Campus>();
    internal DbSet<MapRevision> Revisions => Set<MapRevision>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        var campus = model.Entity<Campus>().ToTable("campuses");
        campus.HasKey(row => row.Id);
        campus.Property(row => row.Id).ValueGeneratedNever();
        campus.HasIndex(row => row.Slug).IsUnique();

        var revision = model.Entity<MapRevision>().ToTable("map_revisions", table =>
            table.HasCheckConstraint("ck_revision_package_sha256", "octet_length(package_sha256) = 32"));
        revision.HasKey(row => row.Id);
        revision.Property(row => row.Id).ValueGeneratedNever();
        revision.HasAlternateKey(row => new { row.CampusId, row.Id });
        revision.HasIndex(row => new { row.CampusId, row.ImportId }).IsUnique();
        revision.HasOne<Campus>().WithMany().HasForeignKey(row => row.CampusId).OnDelete(DeleteBehavior.Restrict);
        revision.HasOne<MapRevision>().WithMany().HasForeignKey(row => new { row.CampusId, Id = row.BaseRevisionId })
            .HasPrincipalKey(row => new { row.CampusId, row.Id }).OnDelete(DeleteBehavior.Restrict);
        campus.HasOne<MapRevision>().WithMany().HasForeignKey(row => new { CampusId = row.Id, Id = row.ActiveRevisionId })
            .HasPrincipalKey(row => new { row.CampusId, row.Id }).OnDelete(DeleteBehavior.Restrict);

        Scoped<Source>(model, "sources");
        var building = Scoped<Building>(model, "buildings");
        building.HasIndex(row => new { row.RevisionId, row.Code }).IsUnique();
        building.HasOne<Source>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.SourceId });

        var floor = Scoped<Floor>(model, "floors");
        floor.HasIndex(row => new { row.RevisionId, row.BuildingId, row.Code }).IsUnique();
        floor.HasIndex(row => new { row.RevisionId, row.BuildingId, row.SortOrder }).IsUnique();
        floor.HasOne<Building>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.BuildingId });
        floor.HasOne<Source>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.SourceId });

        var map = Scoped<MapView>(model, "map_views");
        map.ToTable(table => table.HasCheckConstraint("ck_map_scope_and_size",
            "width > 0 AND height > 0 AND ((kind = 'campus' AND floor_id IS NULL) OR (kind = 'floor' AND floor_id IS NOT NULL))"));
        map.HasIndex(row => new { row.RevisionId, row.FloorId }).IsUnique().AreNullsDistinct(false);
        map.HasOne<Floor>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.FloorId });
        map.HasOne<Source>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.SourceId });

        var place = Scoped<Place>(model, "places");
        place.HasIndex(row => new { row.RevisionId, row.FloorId, row.Kind, row.CodeNormalized }).IsUnique();
        place.HasIndex(row => new { row.RevisionId, row.CodeNormalized });
        place.HasIndex(row => new { row.RevisionId, row.DirectoryRoomId }).IsUnique();
        place.HasOne<Floor>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.FloorId });
        place.HasOne<Source>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.SourceId });

        var feature = Scoped<MapFeature>(model, "map_features");
        feature.Property(row => row.Geometry).HasColumnType("jsonb");
        feature.HasOne<MapView>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.MapViewId });
        feature.HasOne<Building>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.BuildingId });
        feature.HasOne<Place>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.PlaceId });
        feature.HasOne<Source>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.SourceId });

        var node = Scoped<RouteNode>(model, "route_nodes");
        node.HasOne<MapView>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.MapViewId });
        node.HasOne<Source>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.SourceId });

        var link = model.Entity<PlaceNode>().ToTable("place_nodes");
        link.HasKey(row => new { row.RevisionId, row.PlaceId, row.NodeId });
        link.HasOne<Place>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.PlaceId });
        link.HasOne<RouteNode>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.NodeId });

        var edge = Scoped<RouteEdge>(model, "route_edges");
        edge.ToTable(table => table.HasCheckConstraint("ck_route_edge",
            "from_node_id <> to_node_id AND distance_m >= 0 AND duration_s > 0"));
        edge.Property(row => row.Geometry).HasColumnType("jsonb");
        edge.HasOne<RouteNode>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.FromNodeId });
        edge.HasOne<RouteNode>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.ToNodeId });
        edge.HasOne<Source>().WithMany().HasForeignKey(row => new { row.RevisionId, Id = row.SourceId });

        foreach (var entity in model.Model.GetEntityTypes())
            foreach (var property in entity.GetProperties())
                property.SetColumnName(JsonNamingPolicy.SnakeCaseLower.ConvertName(property.Name));
    }

    private static EntityTypeBuilder<T> Scoped<T>(ModelBuilder model, string table) where T : class, IRevisionRow
    {
        var entity = model.Entity<T>().ToTable(table);
        entity.HasKey(row => new { row.RevisionId, row.Id });
        entity.HasOne<MapRevision>().WithMany().HasForeignKey(row => row.RevisionId);
        return entity;
    }
}
