using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Sso.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class TelegramPasswordReset : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "PasswordResetExpiresAt",
                table: "TelegramLinks",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PasswordResetHash",
                table: "TelegramLinks",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_TelegramLinks_PasswordResetHash",
                table: "TelegramLinks",
                column: "PasswordResetHash",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_TelegramLinks_PasswordResetHash",
                table: "TelegramLinks");

            migrationBuilder.DropColumn(
                name: "PasswordResetExpiresAt",
                table: "TelegramLinks");

            migrationBuilder.DropColumn(
                name: "PasswordResetHash",
                table: "TelegramLinks");
        }
    }
}
