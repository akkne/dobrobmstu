using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Sso.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class StudentProfile : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "StudentFullName",
                table: "Accounts",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StudentGroupId",
                table: "Accounts",
                type: "character varying(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StudentGroupName",
                table: "Accounts",
                type: "character varying(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StudentIdNumber",
                table: "Accounts",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "StudyMode",
                table: "Accounts",
                type: "character varying(16)",
                maxLength: 16,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "StudentFullName",
                table: "Accounts");

            migrationBuilder.DropColumn(
                name: "StudentGroupId",
                table: "Accounts");

            migrationBuilder.DropColumn(
                name: "StudentGroupName",
                table: "Accounts");

            migrationBuilder.DropColumn(
                name: "StudentIdNumber",
                table: "Accounts");

            migrationBuilder.DropColumn(
                name: "StudyMode",
                table: "Accounts");
        }
    }
}
