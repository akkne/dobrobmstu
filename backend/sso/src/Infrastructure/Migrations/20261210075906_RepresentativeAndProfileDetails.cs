using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Sso.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class RepresentativeAndProfileDetails : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Avatar",
                table: "Accounts",
                type: "character varying(350000)",
                maxLength: 350000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ContactEmail",
                table: "Accounts",
                type: "character varying(254)",
                maxLength: 254,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LeadGroupId",
                table: "Accounts",
                type: "character varying(128)",
                maxLength: 128,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Avatar",
                table: "Accounts");

            migrationBuilder.DropColumn(
                name: "ContactEmail",
                table: "Accounts");

            migrationBuilder.DropColumn(
                name: "LeadGroupId",
                table: "Accounts");
        }
    }
}
