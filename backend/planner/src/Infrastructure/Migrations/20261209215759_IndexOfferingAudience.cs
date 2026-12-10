using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace PersonalPlanner.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class IndexOfferingAudience : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_Entries_Kind_OfferingId_Removed",
                table: "Entries",
                columns: new[] { "Kind", "OfferingId", "Removed" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Entries_Kind_OfferingId_Removed",
                table: "Entries");
        }
    }
}
