using System;
using System.Text.Json;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Routing.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class InitialRouting : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "buildings",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    revision_id = table.Column<Guid>(type: "uuid", nullable: false),
                    code = table.Column<string>(type: "text", nullable: false),
                    kind = table.Column<string>(type: "text", nullable: false),
                    name_ru = table.Column<string>(type: "text", nullable: false),
                    name_en = table.Column<string>(type: "text", nullable: false),
                    zone_code = table.Column<string>(type: "text", nullable: true),
                    address_ru = table.Column<string>(type: "text", nullable: true),
                    address_en = table.Column<string>(type: "text", nullable: true),
                    source_id = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_buildings", x => new { x.revision_id, x.id });
                });

            migrationBuilder.CreateTable(
                name: "campuses",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    slug = table.Column<string>(type: "text", nullable: false),
                    active_revision_id = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_campuses", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "map_revisions",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    campus_id = table.Column<Guid>(type: "uuid", nullable: false),
                    base_revision_id = table.Column<Guid>(type: "uuid", nullable: true),
                    import_id = table.Column<Guid>(type: "uuid", nullable: false),
                    package_sha256 = table.Column<byte[]>(type: "bytea", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    name_ru = table.Column<string>(type: "text", nullable: false),
                    name_en = table.Column<string>(type: "text", nullable: false),
                    published_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_map_revisions", x => x.id);
                    table.UniqueConstraint("AK_map_revisions_campus_id_id", x => new { x.campus_id, x.id });
                    table.CheckConstraint("ck_revision_package_sha256", "octet_length(package_sha256) = 32");
                    table.ForeignKey(
                        name: "FK_map_revisions_campuses_campus_id",
                        column: x => x.campus_id,
                        principalTable: "campuses",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_map_revisions_map_revisions_campus_id_base_revision_id",
                        columns: x => new { x.campus_id, x.base_revision_id },
                        principalTable: "map_revisions",
                        principalColumns: new[] { "campus_id", "id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "sources",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    revision_id = table.Column<Guid>(type: "uuid", nullable: false),
                    kind = table.Column<string>(type: "text", nullable: false),
                    reference = table.Column<string>(type: "text", nullable: false),
                    verified_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_sources", x => new { x.revision_id, x.id });
                    table.ForeignKey(
                        name: "FK_sources_map_revisions_revision_id",
                        column: x => x.revision_id,
                        principalTable: "map_revisions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "floors",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    revision_id = table.Column<Guid>(type: "uuid", nullable: false),
                    building_id = table.Column<Guid>(type: "uuid", nullable: false),
                    code = table.Column<string>(type: "text", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    label_ru = table.Column<string>(type: "text", nullable: false),
                    label_en = table.Column<string>(type: "text", nullable: false),
                    source_id = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_floors", x => new { x.revision_id, x.id });
                    table.ForeignKey(
                        name: "FK_floors_buildings_revision_id_building_id",
                        columns: x => new { x.revision_id, x.building_id },
                        principalTable: "buildings",
                        principalColumns: new[] { "revision_id", "id" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_floors_map_revisions_revision_id",
                        column: x => x.revision_id,
                        principalTable: "map_revisions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_floors_sources_revision_id_source_id",
                        columns: x => new { x.revision_id, x.source_id },
                        principalTable: "sources",
                        principalColumns: new[] { "revision_id", "id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "map_views",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    revision_id = table.Column<Guid>(type: "uuid", nullable: false),
                    kind = table.Column<string>(type: "text", nullable: false),
                    floor_id = table.Column<Guid>(type: "uuid", nullable: true),
                    width = table.Column<decimal>(type: "numeric", nullable: false),
                    height = table.Column<decimal>(type: "numeric", nullable: false),
                    quality = table.Column<string>(type: "text", nullable: false),
                    source_id = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_map_views", x => new { x.revision_id, x.id });
                    table.CheckConstraint("ck_map_scope_and_size", "width > 0 AND height > 0 AND ((kind = 'campus' AND floor_id IS NULL) OR (kind = 'floor' AND floor_id IS NOT NULL))");
                    table.ForeignKey(
                        name: "FK_map_views_floors_revision_id_floor_id",
                        columns: x => new { x.revision_id, x.floor_id },
                        principalTable: "floors",
                        principalColumns: new[] { "revision_id", "id" });
                    table.ForeignKey(
                        name: "FK_map_views_map_revisions_revision_id",
                        column: x => x.revision_id,
                        principalTable: "map_revisions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_map_views_sources_revision_id_source_id",
                        columns: x => new { x.revision_id, x.source_id },
                        principalTable: "sources",
                        principalColumns: new[] { "revision_id", "id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "places",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    revision_id = table.Column<Guid>(type: "uuid", nullable: false),
                    floor_id = table.Column<Guid>(type: "uuid", nullable: false),
                    kind = table.Column<string>(type: "text", nullable: false),
                    code = table.Column<string>(type: "text", nullable: false),
                    name_ru = table.Column<string>(type: "text", nullable: false),
                    name_en = table.Column<string>(type: "text", nullable: false),
                    source_id = table.Column<Guid>(type: "uuid", nullable: false),
                    is_default_entrance = table.Column<bool>(type: "boolean", nullable: false),
                    directory_room_id = table.Column<string>(type: "text", nullable: true),
                    code_normalized = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_places", x => new { x.revision_id, x.id });
                    table.ForeignKey(
                        name: "FK_places_floors_revision_id_floor_id",
                        columns: x => new { x.revision_id, x.floor_id },
                        principalTable: "floors",
                        principalColumns: new[] { "revision_id", "id" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_places_map_revisions_revision_id",
                        column: x => x.revision_id,
                        principalTable: "map_revisions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_places_sources_revision_id_source_id",
                        columns: x => new { x.revision_id, x.source_id },
                        principalTable: "sources",
                        principalColumns: new[] { "revision_id", "id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "route_nodes",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    revision_id = table.Column<Guid>(type: "uuid", nullable: false),
                    map_view_id = table.Column<Guid>(type: "uuid", nullable: false),
                    kind = table.Column<string>(type: "text", nullable: false),
                    x = table.Column<decimal>(type: "numeric", nullable: false),
                    y = table.Column<decimal>(type: "numeric", nullable: false),
                    source_id = table.Column<Guid>(type: "uuid", nullable: false),
                    connector_code = table.Column<string>(type: "text", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_route_nodes", x => new { x.revision_id, x.id });
                    table.ForeignKey(
                        name: "FK_route_nodes_map_revisions_revision_id",
                        column: x => x.revision_id,
                        principalTable: "map_revisions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_route_nodes_map_views_revision_id_map_view_id",
                        columns: x => new { x.revision_id, x.map_view_id },
                        principalTable: "map_views",
                        principalColumns: new[] { "revision_id", "id" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_route_nodes_sources_revision_id_source_id",
                        columns: x => new { x.revision_id, x.source_id },
                        principalTable: "sources",
                        principalColumns: new[] { "revision_id", "id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "map_features",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    revision_id = table.Column<Guid>(type: "uuid", nullable: false),
                    map_view_id = table.Column<Guid>(type: "uuid", nullable: false),
                    kind = table.Column<string>(type: "text", nullable: false),
                    geometry = table.Column<JsonElement>(type: "jsonb", nullable: false),
                    source_id = table.Column<Guid>(type: "uuid", nullable: false),
                    building_id = table.Column<Guid>(type: "uuid", nullable: true),
                    place_id = table.Column<Guid>(type: "uuid", nullable: true),
                    label_x = table.Column<decimal>(type: "numeric", nullable: true),
                    label_y = table.Column<decimal>(type: "numeric", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_map_features", x => new { x.revision_id, x.id });
                    table.ForeignKey(
                        name: "FK_map_features_buildings_revision_id_building_id",
                        columns: x => new { x.revision_id, x.building_id },
                        principalTable: "buildings",
                        principalColumns: new[] { "revision_id", "id" });
                    table.ForeignKey(
                        name: "FK_map_features_map_revisions_revision_id",
                        column: x => x.revision_id,
                        principalTable: "map_revisions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_map_features_map_views_revision_id_map_view_id",
                        columns: x => new { x.revision_id, x.map_view_id },
                        principalTable: "map_views",
                        principalColumns: new[] { "revision_id", "id" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_map_features_places_revision_id_place_id",
                        columns: x => new { x.revision_id, x.place_id },
                        principalTable: "places",
                        principalColumns: new[] { "revision_id", "id" });
                    table.ForeignKey(
                        name: "FK_map_features_sources_revision_id_source_id",
                        columns: x => new { x.revision_id, x.source_id },
                        principalTable: "sources",
                        principalColumns: new[] { "revision_id", "id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "place_nodes",
                columns: table => new
                {
                    place_id = table.Column<Guid>(type: "uuid", nullable: false),
                    node_id = table.Column<Guid>(type: "uuid", nullable: false),
                    revision_id = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_place_nodes", x => new { x.revision_id, x.place_id, x.node_id });
                    table.ForeignKey(
                        name: "FK_place_nodes_places_revision_id_place_id",
                        columns: x => new { x.revision_id, x.place_id },
                        principalTable: "places",
                        principalColumns: new[] { "revision_id", "id" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_place_nodes_route_nodes_revision_id_node_id",
                        columns: x => new { x.revision_id, x.node_id },
                        principalTable: "route_nodes",
                        principalColumns: new[] { "revision_id", "id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "route_edges",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    revision_id = table.Column<Guid>(type: "uuid", nullable: false),
                    from_node_id = table.Column<Guid>(type: "uuid", nullable: false),
                    to_node_id = table.Column<Guid>(type: "uuid", nullable: false),
                    mode = table.Column<string>(type: "text", nullable: false),
                    distance_m = table.Column<decimal>(type: "numeric", nullable: false),
                    duration_s = table.Column<int>(type: "integer", nullable: false),
                    access = table.Column<string>(type: "text", nullable: false),
                    step_free = table.Column<string>(type: "text", nullable: false),
                    source_id = table.Column<Guid>(type: "uuid", nullable: false),
                    geometry = table.Column<JsonElement>(type: "jsonb", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_route_edges", x => new { x.revision_id, x.id });
                    table.CheckConstraint("ck_route_edge", "from_node_id <> to_node_id AND distance_m >= 0 AND duration_s > 0");
                    table.ForeignKey(
                        name: "FK_route_edges_map_revisions_revision_id",
                        column: x => x.revision_id,
                        principalTable: "map_revisions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_route_edges_route_nodes_revision_id_from_node_id",
                        columns: x => new { x.revision_id, x.from_node_id },
                        principalTable: "route_nodes",
                        principalColumns: new[] { "revision_id", "id" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_route_edges_route_nodes_revision_id_to_node_id",
                        columns: x => new { x.revision_id, x.to_node_id },
                        principalTable: "route_nodes",
                        principalColumns: new[] { "revision_id", "id" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_route_edges_sources_revision_id_source_id",
                        columns: x => new { x.revision_id, x.source_id },
                        principalTable: "sources",
                        principalColumns: new[] { "revision_id", "id" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_buildings_revision_id_code",
                table: "buildings",
                columns: new[] { "revision_id", "code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_buildings_revision_id_source_id",
                table: "buildings",
                columns: new[] { "revision_id", "source_id" });

            migrationBuilder.CreateIndex(
                name: "IX_campuses_id_active_revision_id",
                table: "campuses",
                columns: new[] { "id", "active_revision_id" });

            migrationBuilder.CreateIndex(
                name: "IX_campuses_slug",
                table: "campuses",
                column: "slug",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_floors_revision_id_building_id_code",
                table: "floors",
                columns: new[] { "revision_id", "building_id", "code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_floors_revision_id_building_id_sort_order",
                table: "floors",
                columns: new[] { "revision_id", "building_id", "sort_order" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_floors_revision_id_source_id",
                table: "floors",
                columns: new[] { "revision_id", "source_id" });

            migrationBuilder.CreateIndex(
                name: "IX_map_features_revision_id_building_id",
                table: "map_features",
                columns: new[] { "revision_id", "building_id" });

            migrationBuilder.CreateIndex(
                name: "IX_map_features_revision_id_map_view_id",
                table: "map_features",
                columns: new[] { "revision_id", "map_view_id" });

            migrationBuilder.CreateIndex(
                name: "IX_map_features_revision_id_place_id",
                table: "map_features",
                columns: new[] { "revision_id", "place_id" });

            migrationBuilder.CreateIndex(
                name: "IX_map_features_revision_id_source_id",
                table: "map_features",
                columns: new[] { "revision_id", "source_id" });

            migrationBuilder.CreateIndex(
                name: "IX_map_revisions_campus_id_base_revision_id",
                table: "map_revisions",
                columns: new[] { "campus_id", "base_revision_id" });

            migrationBuilder.CreateIndex(
                name: "IX_map_revisions_campus_id_import_id",
                table: "map_revisions",
                columns: new[] { "campus_id", "import_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_map_views_revision_id_floor_id",
                table: "map_views",
                columns: new[] { "revision_id", "floor_id" },
                unique: true)
                .Annotation("Npgsql:NullsDistinct", false);

            migrationBuilder.CreateIndex(
                name: "IX_map_views_revision_id_source_id",
                table: "map_views",
                columns: new[] { "revision_id", "source_id" });

            migrationBuilder.CreateIndex(
                name: "IX_place_nodes_revision_id_node_id",
                table: "place_nodes",
                columns: new[] { "revision_id", "node_id" });

            migrationBuilder.CreateIndex(
                name: "IX_places_revision_id_code_normalized",
                table: "places",
                columns: new[] { "revision_id", "code_normalized" });

            migrationBuilder.CreateIndex(
                name: "IX_places_revision_id_directory_room_id",
                table: "places",
                columns: new[] { "revision_id", "directory_room_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_places_revision_id_floor_id_kind_code_normalized",
                table: "places",
                columns: new[] { "revision_id", "floor_id", "kind", "code_normalized" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_places_revision_id_source_id",
                table: "places",
                columns: new[] { "revision_id", "source_id" });

            migrationBuilder.CreateIndex(
                name: "IX_route_edges_revision_id_from_node_id",
                table: "route_edges",
                columns: new[] { "revision_id", "from_node_id" });

            migrationBuilder.CreateIndex(
                name: "IX_route_edges_revision_id_source_id",
                table: "route_edges",
                columns: new[] { "revision_id", "source_id" });

            migrationBuilder.CreateIndex(
                name: "IX_route_edges_revision_id_to_node_id",
                table: "route_edges",
                columns: new[] { "revision_id", "to_node_id" });

            migrationBuilder.CreateIndex(
                name: "IX_route_nodes_revision_id_map_view_id",
                table: "route_nodes",
                columns: new[] { "revision_id", "map_view_id" });

            migrationBuilder.CreateIndex(
                name: "IX_route_nodes_revision_id_source_id",
                table: "route_nodes",
                columns: new[] { "revision_id", "source_id" });

            migrationBuilder.AddForeignKey(
                name: "FK_buildings_map_revisions_revision_id",
                table: "buildings",
                column: "revision_id",
                principalTable: "map_revisions",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_buildings_sources_revision_id_source_id",
                table: "buildings",
                columns: new[] { "revision_id", "source_id" },
                principalTable: "sources",
                principalColumns: new[] { "revision_id", "id" },
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_campuses_map_revisions_id_active_revision_id",
                table: "campuses",
                columns: new[] { "id", "active_revision_id" },
                principalTable: "map_revisions",
                principalColumns: new[] { "campus_id", "id" },
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_campuses_map_revisions_id_active_revision_id",
                table: "campuses");

            migrationBuilder.DropTable(
                name: "map_features");

            migrationBuilder.DropTable(
                name: "place_nodes");

            migrationBuilder.DropTable(
                name: "route_edges");

            migrationBuilder.DropTable(
                name: "places");

            migrationBuilder.DropTable(
                name: "route_nodes");

            migrationBuilder.DropTable(
                name: "map_views");

            migrationBuilder.DropTable(
                name: "floors");

            migrationBuilder.DropTable(
                name: "buildings");

            migrationBuilder.DropTable(
                name: "sources");

            migrationBuilder.DropTable(
                name: "map_revisions");

            migrationBuilder.DropTable(
                name: "campuses");
        }
    }
}
