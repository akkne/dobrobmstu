using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Integrations.Infrastructure.Storage.Migrations
{
    /// <inheritdoc />
    public partial class CalDavResourceMapping : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ExternalResourceHref",
                table: "ExternalEntityMappings",
                type: "character varying(512)",
                maxLength: 512,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_ExternalEntityMappings_SyncConfigId_ExternalResourceHref",
                table: "ExternalEntityMappings",
                columns: new[] { "SyncConfigId", "ExternalResourceHref" },
                filter: "\"ExternalResourceHref\" IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_ExternalEntityMappings_SyncConfigId_ExternalResourceHref",
                table: "ExternalEntityMappings");

            migrationBuilder.DropColumn(
                name: "ExternalResourceHref",
                table: "ExternalEntityMappings");
        }
    }
}
