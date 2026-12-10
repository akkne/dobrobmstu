using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SupportService.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AccessRequests : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_tickets_OwnerId_CommandId",
                table: "tickets");

            migrationBuilder.AlterColumn<Guid>(
                name: "OwnerId",
                table: "tickets",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AddColumn<string>(
                name: "ContactEmail",
                table: "tickets",
                type: "character varying(254)",
                maxLength: 254,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_tickets_OwnerId_CommandId",
                table: "tickets",
                columns: new[] { "OwnerId", "CommandId" },
                unique: true)
                .Annotation("Npgsql:NullsDistinct", false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_tickets_OwnerId_CommandId",
                table: "tickets");

            migrationBuilder.DropColumn(
                name: "ContactEmail",
                table: "tickets");

            migrationBuilder.AlterColumn<Guid>(
                name: "OwnerId",
                table: "tickets",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_tickets_OwnerId_CommandId",
                table: "tickets",
                columns: new[] { "OwnerId", "CommandId" },
                unique: true);
        }
    }
}
