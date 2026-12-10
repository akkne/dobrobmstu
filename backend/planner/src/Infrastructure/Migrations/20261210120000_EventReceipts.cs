using System;
using Microsoft.EntityFrameworkCore.Migrations;

namespace PersonalPlanner.Infrastructure.Migrations;

public partial class EventReceipts : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "EventReceipts",
            columns: table => new
            {
                OwnerId = table.Column<Guid>(type: "uuid", nullable: false),
                Operation = table.Column<string>(type: "text", nullable: false),
                Key = table.Column<string>(type: "text", nullable: false),
                RequestHash = table.Column<string>(type: "text", nullable: false),
                Result = table.Column<string>(type: "jsonb", nullable: false)
            },
            constraints: table => table.PrimaryKey("PK_EventReceipts", x => new { x.OwnerId, x.Operation, x.Key }));
    }

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.DropTable("EventReceipts");
}
