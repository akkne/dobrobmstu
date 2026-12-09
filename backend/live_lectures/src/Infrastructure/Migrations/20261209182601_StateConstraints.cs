using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LiveLectures.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class StateConstraints : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddCheckConstraint(
                name: "CK_RoomMembers_Role",
                table: "RoomMembers",
                sql: "\"Role\" IN ('host','listener')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_RoomMembers_State",
                table: "RoomMembers",
                sql: "\"State\" IN ('present','left','removing','removed')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_LiveRooms_EndedAt",
                table: "LiveRooms",
                sql: "(\"State\" = 'ended') = (\"EndedAt\" IS NOT NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "CK_LiveRooms_State",
                table: "LiveRooms",
                sql: "\"State\" IN ('live','ending','ended')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_AccessChanges_Kind",
                table: "AccessChanges",
                sql: "\"Kind\" IN ('remove','leave','expire','end')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_RoomMembers_Role",
                table: "RoomMembers");

            migrationBuilder.DropCheckConstraint(
                name: "CK_RoomMembers_State",
                table: "RoomMembers");

            migrationBuilder.DropCheckConstraint(
                name: "CK_LiveRooms_EndedAt",
                table: "LiveRooms");

            migrationBuilder.DropCheckConstraint(
                name: "CK_LiveRooms_State",
                table: "LiveRooms");

            migrationBuilder.DropCheckConstraint(
                name: "CK_AccessChanges_Kind",
                table: "AccessChanges");
        }
    }
}
