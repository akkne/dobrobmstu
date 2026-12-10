using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AiContext.Storage.Migrations
{
    /// <inheritdoc />
    public partial class InitialContext : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "History",
                columns: table => new
                {
                    EventId = table.Column<Guid>(type: "uuid", nullable: false),
                    Source = table.Column<string>(type: "text", nullable: false),
                    EntityType = table.Column<string>(type: "text", nullable: false),
                    EntityId = table.Column<string>(type: "text", nullable: false),
                    EntityVersion = table.Column<long>(type: "bigint", nullable: false),
                    Type = table.Column<string>(type: "text", nullable: false),
                    OccurredAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    Facts = table.Column<string>(type: "jsonb", nullable: false),
                    Topic = table.Column<string>(type: "text", nullable: false),
                    Partition = table.Column<int>(type: "integer", nullable: false),
                    Offset = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_History", x => x.EventId);
                });

            migrationBuilder.CreateTable(
                name: "IndexJobs",
                columns: table => new
                {
                    Source = table.Column<string>(type: "text", nullable: false),
                    EntityType = table.Column<string>(type: "text", nullable: false),
                    EntityId = table.Column<string>(type: "text", nullable: false),
                    EntityVersion = table.Column<long>(type: "bigint", nullable: false),
                    Attempts = table.Column<int>(type: "integer", nullable: false),
                    AvailableAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    QueuedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IndexJobs", x => new { x.Source, x.EntityType, x.EntityId });
                });

            migrationBuilder.CreateTable(
                name: "Projections",
                columns: table => new
                {
                    Source = table.Column<string>(type: "text", nullable: false),
                    EntityType = table.Column<string>(type: "text", nullable: false),
                    EntityId = table.Column<string>(type: "text", nullable: false),
                    EntityVersion = table.Column<long>(type: "bigint", nullable: false),
                    LatestEventId = table.Column<Guid>(type: "uuid", nullable: false),
                    Suppressed = table.Column<bool>(type: "boolean", nullable: false),
                    Facts = table.Column<string>(type: "jsonb", nullable: false),
                    MissingVersions = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Projections", x => new { x.Source, x.EntityType, x.EntityId });
                });

            migrationBuilder.CreateTable(
                name: "Rejected",
                columns: table => new
                {
                    Topic = table.Column<string>(type: "text", nullable: false),
                    Partition = table.Column<int>(type: "integer", nullable: false),
                    Offset = table.Column<long>(type: "bigint", nullable: false),
                    EventId = table.Column<Guid>(type: "uuid", nullable: true),
                    Reason = table.Column<string>(type: "text", nullable: false),
                    Sha256 = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Rejected", x => new { x.Topic, x.Partition, x.Offset });
                });

            migrationBuilder.CreateIndex(
                name: "IX_History_OccurredAt",
                table: "History",
                column: "OccurredAt");

            migrationBuilder.CreateIndex(
                name: "IX_History_Source_EntityType_EntityId_EntityVersion",
                table: "History",
                columns: new[] { "Source", "EntityType", "EntityId", "EntityVersion" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_IndexJobs_AvailableAt",
                table: "IndexJobs",
                column: "AvailableAt");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "History");

            migrationBuilder.DropTable(
                name: "IndexJobs");

            migrationBuilder.DropTable(
                name: "Projections");

            migrationBuilder.DropTable(
                name: "Rejected");
        }
    }
}
