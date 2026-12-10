using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AiContext.Storage.Migrations;

public partial class LibraryRecords : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "LibraryRecords",
            columns: table => new
            {
                Id = table.Column<string>(type: "text", nullable: false),
                SourceUrl = table.Column<string>(type: "text", nullable: false),
                Isbn = table.Column<string>(type: "text", nullable: true),
                Version = table.Column<long>(type: "bigint", nullable: false),
                Withdrawn = table.Column<bool>(type: "boolean", nullable: false),
                Metadata = table.Column<string>(type: "jsonb", nullable: false)
            },
            constraints: table => table.PrimaryKey("PK_LibraryRecords", x => x.Id));

        migrationBuilder.CreateIndex("IX_LibraryRecords_Isbn", "LibraryRecords", "Isbn", unique: true);
        migrationBuilder.CreateIndex("IX_LibraryRecords_SourceUrl", "LibraryRecords", "SourceUrl", unique: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.DropTable("LibraryRecords");
}
