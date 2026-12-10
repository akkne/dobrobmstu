using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Infrastructure;

#nullable disable

namespace Scheduling.Infrastructure.Migrations;

[DbContext(typeof(SchedulingDb))]
[Migration("20261210130000_BmstuScheduleCatalog")]
public partial class BmstuScheduleCatalog : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "CatalogScheduleEntries",
            columns: table => new
            {
                Id = table.Column<string>(type: "text", nullable: false),
                SourceId = table.Column<string>(type: "text", nullable: false),
                GroupName = table.Column<string>(type: "text", nullable: false),
                GroupUrlId = table.Column<string>(type: "text", nullable: true),
                Title = table.Column<string>(type: "text", nullable: false),
                StartsAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                EndsAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                TimeZoneId = table.Column<string>(type: "text", nullable: false),
                Recurrence = table.Column<string>(type: "text", nullable: true),
                Location = table.Column<string>(type: "text", nullable: true),
                Description = table.Column<string>(type: "text", nullable: true),
                Teachers = table.Column<string[]>(type: "text[]", nullable: false),
                TeacherIds = table.Column<string[]>(type: "text[]", nullable: false)
            },
            constraints: table => table.PrimaryKey("PK_CatalogScheduleEntries", x => x.Id));

        migrationBuilder.CreateTable(
            name: "CatalogScheduleSnapshots",
            columns: table => new
            {
                Id = table.Column<string>(type: "text", nullable: false),
                Payload = table.Column<string>(type: "jsonb", nullable: false),
                ImportedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table => table.PrimaryKey("PK_CatalogScheduleSnapshots", x => x.Id));

        migrationBuilder.CreateIndex(name: "IX_CatalogScheduleEntries_GroupName_StartsAt", table: "CatalogScheduleEntries", columns: new[] { "GroupName", "StartsAt" });
        migrationBuilder.CreateIndex(name: "IX_CatalogScheduleEntries_GroupUrlId", table: "CatalogScheduleEntries", column: "GroupUrlId");
        migrationBuilder.CreateIndex(name: "IX_CatalogScheduleEntries_TeacherIds", table: "CatalogScheduleEntries", column: "TeacherIds").Annotation("Npgsql:IndexMethod", "gin");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "CatalogScheduleEntries");
        migrationBuilder.DropTable(name: "CatalogScheduleSnapshots");
    }
}
