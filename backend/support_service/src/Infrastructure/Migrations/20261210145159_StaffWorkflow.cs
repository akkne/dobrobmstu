using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SupportService.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class StaffWorkflow : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "AiCompletedAt",
                table: "tickets",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "AiOutcome",
                table: "tickets",
                type: "character varying(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "AssigneeId",
                table: "tickets",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Building",
                table: "tickets",
                type: "character varying(120)",
                maxLength: 120,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "ClosedAt",
                table: "tickets",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "FirstReplyAt",
                table: "tickets",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Priority",
                table: "tickets",
                type: "character varying(8)",
                maxLength: 8,
                nullable: false,
                defaultValue: "normal");

            migrationBuilder.AddColumn<Guid>(
                name: "RelatedTicketId",
                table: "tickets",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ReopenCount",
                table: "tickets",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "Topic",
                table: "tickets",
                type: "character varying(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "WorkStatus",
                table: "tickets",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "new");

            migrationBuilder.CreateTable(
                name: "work_entries",
                columns: table => new
                {
                    TicketId = table.Column<Guid>(type: "uuid", nullable: false),
                    CommandId = table.Column<Guid>(type: "uuid", nullable: false),
                    ActorId = table.Column<Guid>(type: "uuid", nullable: false),
                    Action = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    RequestHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    IsPublic = table.Column<bool>(type: "boolean", nullable: false),
                    Text = table.Column<string>(type: "character varying(1500)", maxLength: 1500, nullable: true),
                    Value = table.Column<string>(type: "text", nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    Revision = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_work_entries", x => new { x.TicketId, x.CommandId });
                    table.ForeignKey(
                        name: "FK_work_entries_tickets_TicketId",
                        column: x => x.TicketId,
                        principalTable: "tickets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_tickets_RelatedTicketId",
                table: "tickets",
                column: "RelatedTicketId");

            migrationBuilder.CreateIndex(
                name: "IX_tickets_Status_DecidedAt",
                table: "tickets",
                columns: new[] { "Status", "DecidedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_tickets_Status_WorkStatus_AssigneeId",
                table: "tickets",
                columns: new[] { "Status", "WorkStatus", "AssigneeId" });

            migrationBuilder.CreateIndex(
                name: "IX_work_entries_Action_CreatedAt",
                table: "work_entries",
                columns: new[] { "Action", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_work_entries_TicketId_Revision",
                table: "work_entries",
                columns: new[] { "TicketId", "Revision" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_tickets_tickets_RelatedTicketId",
                table: "tickets",
                column: "RelatedTicketId",
                principalTable: "tickets",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_tickets_tickets_RelatedTicketId",
                table: "tickets");

            migrationBuilder.DropTable(
                name: "work_entries");

            migrationBuilder.DropIndex(
                name: "IX_tickets_RelatedTicketId",
                table: "tickets");

            migrationBuilder.DropIndex(
                name: "IX_tickets_Status_DecidedAt",
                table: "tickets");

            migrationBuilder.DropIndex(
                name: "IX_tickets_Status_WorkStatus_AssigneeId",
                table: "tickets");

            migrationBuilder.DropColumn(
                name: "AiCompletedAt",
                table: "tickets");

            migrationBuilder.DropColumn(
                name: "AiOutcome",
                table: "tickets");

            migrationBuilder.DropColumn(
                name: "AssigneeId",
                table: "tickets");

            migrationBuilder.DropColumn(
                name: "Building",
                table: "tickets");

            migrationBuilder.DropColumn(
                name: "ClosedAt",
                table: "tickets");

            migrationBuilder.DropColumn(
                name: "FirstReplyAt",
                table: "tickets");

            migrationBuilder.DropColumn(
                name: "Priority",
                table: "tickets");

            migrationBuilder.DropColumn(
                name: "RelatedTicketId",
                table: "tickets");

            migrationBuilder.DropColumn(
                name: "ReopenCount",
                table: "tickets");

            migrationBuilder.DropColumn(
                name: "Topic",
                table: "tickets");

            migrationBuilder.DropColumn(
                name: "WorkStatus",
                table: "tickets");
        }
    }
}
