using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Integrations.Infrastructure.Storage.Migrations
{
    /// <inheritdoc />
    public partial class InitialIntegrationsSchema : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "IntegrationAuditLogs",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerAccountId = table.Column<Guid>(type: "uuid", nullable: false),
                    ConnectionId = table.Column<Guid>(type: "uuid", nullable: true),
                    ActorAccountId = table.Column<Guid>(type: "uuid", nullable: true),
                    Action = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    Outcome = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    ErrorCode = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    MetadataJson = table.Column<string>(type: "jsonb", nullable: false),
                    OccurredAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IntegrationAuditLogs", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "IntegrationConnections",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerAccountId = table.Column<Guid>(type: "uuid", nullable: false),
                    ProviderKey = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    Category = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    ExternalAccountId = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    ExternalAccountLabel = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    Status = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    GrantedScopes = table.Column<string[]>(type: "text[]", nullable: false),
                    LastHealthCheckAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    LastErrorCode = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IntegrationConnections", x => x.Id);
                    table.UniqueConstraint("AK_IntegrationConnections_Id_OwnerAccountId", x => new { x.Id, x.OwnerAccountId });
                });

            migrationBuilder.CreateTable(
                name: "IntegrationOutboxMessages",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Topic = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false),
                    PartitionKey = table.Column<Guid>(type: "uuid", nullable: false),
                    EventType = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    PayloadJson = table.Column<string>(type: "jsonb", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    PublishedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IntegrationOutboxMessages", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "ExternalResources",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ConnectionId = table.Column<Guid>(type: "uuid", nullable: false),
                    ExternalResourceId = table.Column<string>(type: "character varying(512)", maxLength: 512, nullable: false),
                    DisplayName = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    TimeZone = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    AccessRole = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    IsPrimary = table.Column<bool>(type: "boolean", nullable: false),
                    SupportedCapabilities = table.Column<string[]>(type: "text[]", nullable: false),
                    IsDeletedUpstream = table.Column<bool>(type: "boolean", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ExternalResources", x => x.Id);
                    table.UniqueConstraint("AK_ExternalResources_Id_ConnectionId", x => new { x.Id, x.ConnectionId });
                    table.ForeignKey(
                        name: "FK_ExternalResources_IntegrationConnections_ConnectionId",
                        column: x => x.ConnectionId,
                        principalTable: "IntegrationConnections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "IntegrationCredentials",
                columns: table => new
                {
                    ConnectionId = table.Column<Guid>(type: "uuid", nullable: false),
                    MasterKeyId = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    EncryptedDek = table.Column<byte[]>(type: "bytea", nullable: false),
                    DekNonce = table.Column<byte[]>(type: "bytea", nullable: false),
                    CiphertextPayload = table.Column<byte[]>(type: "bytea", nullable: false),
                    PayloadNonce = table.Column<byte[]>(type: "bytea", nullable: false),
                    AccessExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    RefreshLeaseOwner = table.Column<Guid>(type: "uuid", nullable: true),
                    RefreshLeaseUntil = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    RotatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    Version = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IntegrationCredentials", x => x.ConnectionId);
                    table.ForeignKey(
                        name: "FK_IntegrationCredentials_IntegrationConnections_ConnectionId",
                        column: x => x.ConnectionId,
                        principalTable: "IntegrationConnections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "IntegrationOAuthStates",
                columns: table => new
                {
                    StateHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    OwnerAccountId = table.Column<Guid>(type: "uuid", nullable: false),
                    ProviderKey = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    BrowserBindingHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    EncryptedVerifier = table.Column<byte[]>(type: "bytea", nullable: false),
                    RequestedDirection = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    RedirectPath = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    ReconnectConnectionId = table.Column<Guid>(type: "uuid", nullable: true),
                    ExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ConsumedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IntegrationOAuthStates", x => x.StateHash);
                    table.ForeignKey(
                        name: "FK_IntegrationOAuthStates_IntegrationConnections_ReconnectConn~",
                        columns: x => new { x.ReconnectConnectionId, x.OwnerAccountId },
                        principalTable: "IntegrationConnections",
                        principalColumns: new[] { "Id", "OwnerAccountId" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "IntegrationSyncConfigs",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ConnectionId = table.Column<Guid>(type: "uuid", nullable: false),
                    ExternalResourceId = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerAccountId = table.Column<Guid>(type: "uuid", nullable: false),
                    InternalTargetKind = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    InternalTargetId = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    IsEnabled = table.Column<bool>(type: "boolean", nullable: false),
                    AutomaticSync = table.Column<bool>(type: "boolean", nullable: false),
                    Direction = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    ConflictPolicy = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    SyncWindowPastDays = table.Column<int>(type: "integer", nullable: false),
                    SyncWindowFutureDays = table.Column<int>(type: "integer", nullable: false),
                    AutoSyncIntervalMinutes = table.Column<int>(type: "integer", nullable: false),
                    Version = table.Column<int>(type: "integer", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IntegrationSyncConfigs", x => x.Id);
                    table.UniqueConstraint("AK_IntegrationSyncConfigs_Id_ConnectionId", x => new { x.Id, x.ConnectionId });
                    table.UniqueConstraint("AK_IntegrationSyncConfigs_Id_OwnerAccountId", x => new { x.Id, x.OwnerAccountId });
                    table.ForeignKey(
                        name: "FK_IntegrationSyncConfigs_ExternalResources_ExternalResourceId~",
                        columns: x => new { x.ExternalResourceId, x.ConnectionId },
                        principalTable: "ExternalResources",
                        principalColumns: new[] { "Id", "ConnectionId" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_IntegrationSyncConfigs_IntegrationConnections_ConnectionId_~",
                        columns: x => new { x.ConnectionId, x.OwnerAccountId },
                        principalTable: "IntegrationConnections",
                        principalColumns: new[] { "Id", "OwnerAccountId" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "ExternalEntityMappings",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    SyncConfigId = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerAccountId = table.Column<Guid>(type: "uuid", nullable: false),
                    InternalEntityId = table.Column<Guid>(type: "uuid", nullable: false),
                    ExternalEntityId = table.Column<string>(type: "character varying(512)", maxLength: 512, nullable: false),
                    ExternalETag = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: true),
                    InternalRevision = table.Column<long>(type: "bigint", nullable: false),
                    LastSyncedCanonicalHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    LastSyncedSnapshotJson = table.Column<string>(type: "jsonb", nullable: true),
                    PreservedProviderRawData = table.Column<byte[]>(type: "bytea", nullable: true),
                    Imported = table.Column<bool>(type: "boolean", nullable: false),
                    LastWriteOperationId = table.Column<Guid>(type: "uuid", nullable: true),
                    HasConflict = table.Column<bool>(type: "boolean", nullable: false),
                    TombstonedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    LastSyncedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ExternalEntityMappings", x => x.Id);
                    table.UniqueConstraint("AK_ExternalEntityMappings_Id_SyncConfigId", x => new { x.Id, x.SyncConfigId });
                    table.ForeignKey(
                        name: "FK_ExternalEntityMappings_IntegrationSyncConfigs_SyncConfigId_~",
                        columns: x => new { x.SyncConfigId, x.OwnerAccountId },
                        principalTable: "IntegrationSyncConfigs",
                        principalColumns: new[] { "Id", "OwnerAccountId" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "IntegrationSyncJobs",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    OwnerAccountId = table.Column<Guid>(type: "uuid", nullable: false),
                    ConnectionId = table.Column<Guid>(type: "uuid", nullable: false),
                    SyncConfigId = table.Column<Guid>(type: "uuid", nullable: true),
                    JobKind = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    Status = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    Priority = table.Column<short>(type: "smallint", nullable: false),
                    DeduplicationKey = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    IdempotencyKey = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: true),
                    PayloadJson = table.Column<string>(type: "jsonb", nullable: false),
                    Attempt = table.Column<int>(type: "integer", nullable: false),
                    MaxAttempts = table.Column<int>(type: "integer", nullable: false),
                    NextRunAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    LockedByWorker = table.Column<Guid>(type: "uuid", nullable: true),
                    LockedUntil = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    StartedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    CompletedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    ErrorCode = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    CorrelationId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IntegrationSyncJobs", x => x.Id);
                    table.ForeignKey(
                        name: "FK_IntegrationSyncJobs_IntegrationConnections_ConnectionId_Own~",
                        columns: x => new { x.ConnectionId, x.OwnerAccountId },
                        principalTable: "IntegrationConnections",
                        principalColumns: new[] { "Id", "OwnerAccountId" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_IntegrationSyncJobs_IntegrationSyncConfigs_SyncConfigId_Con~",
                        columns: x => new { x.SyncConfigId, x.ConnectionId },
                        principalTable: "IntegrationSyncConfigs",
                        principalColumns: new[] { "Id", "ConnectionId" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "IntegrationSyncStates",
                columns: table => new
                {
                    SyncConfigId = table.Column<Guid>(type: "uuid", nullable: false),
                    SyncToken = table.Column<string>(type: "text", nullable: true),
                    PaginationCheckpointJson = table.Column<string>(type: "jsonb", nullable: true),
                    LastAttemptAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    LastSuccessAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    NextScheduledSyncAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    ConsecutiveFailures = table.Column<int>(type: "integer", nullable: false),
                    ActiveLeaseJobId = table.Column<Guid>(type: "uuid", nullable: true),
                    ActiveLeaseUntil = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    LastSyncStatsJson = table.Column<string>(type: "jsonb", nullable: true),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IntegrationSyncStates", x => x.SyncConfigId);
                    table.ForeignKey(
                        name: "FK_IntegrationSyncStates_IntegrationSyncConfigs_SyncConfigId",
                        column: x => x.SyncConfigId,
                        principalTable: "IntegrationSyncConfigs",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "IntegrationWebhookSubscriptions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ConnectionId = table.Column<Guid>(type: "uuid", nullable: false),
                    SyncConfigId = table.Column<Guid>(type: "uuid", nullable: false),
                    ProviderKey = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    ExternalResourceId = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: true),
                    VerifierTokenHash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    LastMessageNumber = table.Column<long>(type: "bigint", nullable: false),
                    Status = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    ExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    RenewAfterAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    LastNotificationAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IntegrationWebhookSubscriptions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_IntegrationWebhookSubscriptions_IntegrationSyncConfigs_Sync~",
                        columns: x => new { x.SyncConfigId, x.ConnectionId },
                        principalTable: "IntegrationSyncConfigs",
                        principalColumns: new[] { "Id", "ConnectionId" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "IntegrationConflicts",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    SyncConfigId = table.Column<Guid>(type: "uuid", nullable: false),
                    MappingId = table.Column<Guid>(type: "uuid", nullable: true),
                    OwnerAccountId = table.Column<Guid>(type: "uuid", nullable: false),
                    ConflictType = table.Column<string>(type: "character varying(48)", maxLength: 48, nullable: false),
                    Status = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    AppliedPolicy = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    BaseSnapshotJson = table.Column<string>(type: "jsonb", nullable: true),
                    InternalSnapshotJson = table.Column<string>(type: "jsonb", nullable: true),
                    ExternalSnapshotJson = table.Column<string>(type: "jsonb", nullable: true),
                    ConflictingFields = table.Column<string[]>(type: "text[]", nullable: false),
                    ResolvedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    xmin = table.Column<uint>(type: "xid", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IntegrationConflicts", x => x.Id);
                    table.ForeignKey(
                        name: "FK_IntegrationConflicts_ExternalEntityMappings_MappingId_SyncC~",
                        columns: x => new { x.MappingId, x.SyncConfigId },
                        principalTable: "ExternalEntityMappings",
                        principalColumns: new[] { "Id", "SyncConfigId" },
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_IntegrationConflicts_IntegrationSyncConfigs_SyncConfigId_Ow~",
                        columns: x => new { x.SyncConfigId, x.OwnerAccountId },
                        principalTable: "IntegrationSyncConfigs",
                        principalColumns: new[] { "Id", "OwnerAccountId" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ExternalEntityMappings_OwnerAccountId_InternalEntityId",
                table: "ExternalEntityMappings",
                columns: new[] { "OwnerAccountId", "InternalEntityId" });

            migrationBuilder.CreateIndex(
                name: "IX_ExternalEntityMappings_SyncConfigId_ExternalEntityId",
                table: "ExternalEntityMappings",
                columns: new[] { "SyncConfigId", "ExternalEntityId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ExternalEntityMappings_SyncConfigId_InternalEntityId",
                table: "ExternalEntityMappings",
                columns: new[] { "SyncConfigId", "InternalEntityId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ExternalEntityMappings_SyncConfigId_OwnerAccountId",
                table: "ExternalEntityMappings",
                columns: new[] { "SyncConfigId", "OwnerAccountId" });

            migrationBuilder.CreateIndex(
                name: "IX_ExternalEntityMappings_TombstonedAt",
                table: "ExternalEntityMappings",
                column: "TombstonedAt",
                filter: "\"TombstonedAt\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_ExternalResources_ConnectionId_ExternalResourceId",
                table: "ExternalResources",
                columns: new[] { "ConnectionId", "ExternalResourceId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationAuditLogs_ConnectionId_OccurredAt",
                table: "IntegrationAuditLogs",
                columns: new[] { "ConnectionId", "OccurredAt" });

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationAuditLogs_OwnerAccountId_OccurredAt",
                table: "IntegrationAuditLogs",
                columns: new[] { "OwnerAccountId", "OccurredAt" },
                descending: new[] { false, true });

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationConflicts_MappingId_SyncConfigId",
                table: "IntegrationConflicts",
                columns: new[] { "MappingId", "SyncConfigId" });

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationConflicts_OwnerAccountId_CreatedAt",
                table: "IntegrationConflicts",
                columns: new[] { "OwnerAccountId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationConflicts_SyncConfigId_OwnerAccountId",
                table: "IntegrationConflicts",
                columns: new[] { "SyncConfigId", "OwnerAccountId" });

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationConnections_OwnerAccountId_ProviderKey_ExternalA~",
                table: "IntegrationConnections",
                columns: new[] { "OwnerAccountId", "ProviderKey", "ExternalAccountId" },
                unique: true,
                filter: "\"Status\" <> 'Disconnected'");

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationConnections_OwnerAccountId_Status",
                table: "IntegrationConnections",
                columns: new[] { "OwnerAccountId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationOAuthStates_ExpiresAt",
                table: "IntegrationOAuthStates",
                column: "ExpiresAt");

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationOAuthStates_ReconnectConnectionId_OwnerAccountId",
                table: "IntegrationOAuthStates",
                columns: new[] { "ReconnectConnectionId", "OwnerAccountId" });

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationOutboxMessages_CreatedAt",
                table: "IntegrationOutboxMessages",
                column: "CreatedAt",
                filter: "\"PublishedAt\" IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationSyncConfigs_ConnectionId_OwnerAccountId",
                table: "IntegrationSyncConfigs",
                columns: new[] { "ConnectionId", "OwnerAccountId" });

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationSyncConfigs_ExternalResourceId_ConnectionId",
                table: "IntegrationSyncConfigs",
                columns: new[] { "ExternalResourceId", "ConnectionId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationSyncJobs_ConnectionId_OwnerAccountId",
                table: "IntegrationSyncJobs",
                columns: new[] { "ConnectionId", "OwnerAccountId" });

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationSyncJobs_OwnerAccountId_IdempotencyKey",
                table: "IntegrationSyncJobs",
                columns: new[] { "OwnerAccountId", "IdempotencyKey" },
                unique: true,
                filter: "\"IdempotencyKey\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationSyncJobs_Status_NextRunAt_Priority",
                table: "IntegrationSyncJobs",
                columns: new[] { "Status", "NextRunAt", "Priority" });

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationSyncJobs_SyncConfigId_ConnectionId",
                table: "IntegrationSyncJobs",
                columns: new[] { "SyncConfigId", "ConnectionId" });

            migrationBuilder.CreateIndex(
                name: "UX_Jobs_ActiveDeduplication",
                table: "IntegrationSyncJobs",
                column: "DeduplicationKey",
                unique: true,
                filter: "\"Status\" IN ('pending', 'running', 'retry_scheduled')");

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationSyncStates_NextScheduledSyncAt",
                table: "IntegrationSyncStates",
                column: "NextScheduledSyncAt");

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationWebhookSubscriptions_ExpiresAt",
                table: "IntegrationWebhookSubscriptions",
                column: "ExpiresAt");

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationWebhookSubscriptions_RenewAfterAt",
                table: "IntegrationWebhookSubscriptions",
                column: "RenewAfterAt");

            migrationBuilder.CreateIndex(
                name: "IX_IntegrationWebhookSubscriptions_SyncConfigId_ConnectionId",
                table: "IntegrationWebhookSubscriptions",
                columns: new[] { "SyncConfigId", "ConnectionId" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "IntegrationAuditLogs");

            migrationBuilder.DropTable(
                name: "IntegrationConflicts");

            migrationBuilder.DropTable(
                name: "IntegrationCredentials");

            migrationBuilder.DropTable(
                name: "IntegrationOAuthStates");

            migrationBuilder.DropTable(
                name: "IntegrationOutboxMessages");

            migrationBuilder.DropTable(
                name: "IntegrationSyncJobs");

            migrationBuilder.DropTable(
                name: "IntegrationSyncStates");

            migrationBuilder.DropTable(
                name: "IntegrationWebhookSubscriptions");

            migrationBuilder.DropTable(
                name: "ExternalEntityMappings");

            migrationBuilder.DropTable(
                name: "IntegrationSyncConfigs");

            migrationBuilder.DropTable(
                name: "ExternalResources");

            migrationBuilder.DropTable(
                name: "IntegrationConnections");
        }
    }
}
