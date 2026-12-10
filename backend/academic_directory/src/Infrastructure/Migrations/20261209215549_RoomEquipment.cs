using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AcademicDirectory.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class RoomEquipment : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string[]>(
                name: "Equipment",
                table: "Rooms",
                type: "text[]",
                nullable: false,
                defaultValue: new string[0]);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Equipment",
                table: "Rooms");
        }
    }
}
