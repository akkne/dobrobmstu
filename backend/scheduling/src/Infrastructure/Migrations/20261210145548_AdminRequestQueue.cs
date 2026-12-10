using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Scheduling.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AdminRequestQueue : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "CreatedAt",
                table: "Requests",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.Sql("""
                UPDATE "Requests" AS request
                SET "CreatedAt" = (event."Payload"::jsonb->>'occurredAt')::timestamptz
                FROM "Outbox" AS event
                WHERE event."EntityType" = 'request' AND event."EntityVersion" = 1
                    AND event."EntityId" = request."Id"::text
                """);

            migrationBuilder.CreateIndex(
                name: "IX_Requests_DecidedAt",
                table: "Requests",
                column: "DecidedAt");

            migrationBuilder.CreateIndex(
                name: "IX_Requests_Status_CreatedAt_Id",
                table: "Requests",
                columns: new[] { "Status", "CreatedAt", "Id" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Requests_DecidedAt",
                table: "Requests");

            migrationBuilder.DropIndex(
                name: "IX_Requests_Status_CreatedAt_Id",
                table: "Requests");

            migrationBuilder.DropColumn(
                name: "CreatedAt",
                table: "Requests");
        }
    }
}
