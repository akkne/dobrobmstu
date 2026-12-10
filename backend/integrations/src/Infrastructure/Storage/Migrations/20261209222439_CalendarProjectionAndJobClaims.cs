using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Integrations.Infrastructure.Storage.Migrations
{
    /// <inheritdoc />
    public partial class CalendarProjectionAndJobClaims : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                CREATE FUNCTION read_integration_job_candidate(instant timestamptz)
                RETURNS TABLE("Id" uuid)
                LANGUAGE SQL VOLATILE
                AS $$
                    SELECT jobs."Id"
                    FROM "IntegrationSyncJobs" AS jobs
                    WHERE (jobs."Status" IN ('pending', 'retry_scheduled') AND jobs."NextRunAt" <= instant)
                        OR (jobs."Status" = 'running' AND jobs."LockedUntil" <= instant)
                    ORDER BY jobs."Priority", jobs."NextRunAt", jobs."Id"
                    LIMIT 1
                    FOR UPDATE SKIP LOCKED;
                $$;
                """);


            migrationBuilder.AddColumn<string>(
                name: "FollowUpKind",
                table: "IntegrationSyncJobs",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "LastSeenSnapshotId",
                table: "ExternalEntityMappings",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "IntegrationCalendarEvents",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerAccountId = table.Column<Guid>(type: "uuid", nullable: false),
                    TargetSyncConfigId = table.Column<Guid>(type: "uuid", nullable: true),
                    OriginSyncConfigId = table.Column<Guid>(type: "uuid", nullable: true),
                    EventJson = table.Column<string>(type: "jsonb", nullable: true),
                    Revision = table.Column<long>(type: "bigint", nullable: false),
                    ChangedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IntegrationCalendarEvents", x => x.Id);
                    table.ForeignKey(
                        name: "FK_IntegrationCalendarEvents_IntegrationSyncConfigs_TargetSync~",
                        column: x => x.TargetSyncConfigId,
                        principalTable: "IntegrationSyncConfigs",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationCalendarEvents_OwnerAccountId_TargetSyncConfigId",
                table: "IntegrationCalendarEvents",
                columns: new[] { "OwnerAccountId", "TargetSyncConfigId" });

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationCalendarEvents_TargetSyncConfigId",
                table: "IntegrationCalendarEvents",
                column: "TargetSyncConfigId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DROP FUNCTION read_integration_job_candidate(timestamptz);");
            migrationBuilder.DropTable(
                name: "IntegrationCalendarEvents");

            migrationBuilder.DropColumn(
                name: "FollowUpKind",
                table: "IntegrationSyncJobs");

            migrationBuilder.DropColumn(
                name: "LastSeenSnapshotId",
                table: "ExternalEntityMappings");
        }
    }
}
