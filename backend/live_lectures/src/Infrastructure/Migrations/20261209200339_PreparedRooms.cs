using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LiveLectures.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class PreparedRooms : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_LiveRooms_State",
                table: "LiveRooms");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "StartedAt",
                table: "LiveRooms",
                type: "timestamp with time zone",
                nullable: true,
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "HostDeadlineAt",
                table: "LiveRooms",
                type: "timestamp with time zone",
                nullable: true,
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "PreparedAt",
                table: "LiveRooms",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_LiveRooms_State",
                table: "LiveRooms",
                sql: "\"State\" IN ('prepared','live','ending','ended')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_LiveRooms_Timestamps",
                table: "LiveRooms",
                sql: "(\"PreparedAt\" IS NOT NULL OR \"StartedAt\" IS NOT NULL) AND (\"StartedAt\" IS NULL) = (\"HostDeadlineAt\" IS NULL) AND (\"State\" <> 'prepared' OR \"StartedAt\" IS NULL) AND (\"State\" NOT IN ('live','ending') OR \"StartedAt\" IS NOT NULL)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The previous schema cannot retain a lesson's preparation timestamp.
            migrationBuilder.AddCheckConstraint(
                name: "CK_Downgrade_Requires_No_Prepared_Lessons",
                table: "LiveRooms",
                sql: "\"PreparedAt\" IS NULL");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Downgrade_Requires_No_Prepared_Lessons",
                table: "LiveRooms");

            migrationBuilder.DropCheckConstraint(
                name: "CK_LiveRooms_State",
                table: "LiveRooms");

            migrationBuilder.DropCheckConstraint(
                name: "CK_LiveRooms_Timestamps",
                table: "LiveRooms");

            migrationBuilder.DropColumn(
                name: "PreparedAt",
                table: "LiveRooms");

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "StartedAt",
                table: "LiveRooms",
                type: "timestamp with time zone",
                nullable: false,
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone",
                oldNullable: true);

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "HostDeadlineAt",
                table: "LiveRooms",
                type: "timestamp with time zone",
                nullable: false,
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone",
                oldNullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "CK_LiveRooms_State",
                table: "LiveRooms",
                sql: "\"State\" IN ('live','ending','ended')");
        }
    }
}
