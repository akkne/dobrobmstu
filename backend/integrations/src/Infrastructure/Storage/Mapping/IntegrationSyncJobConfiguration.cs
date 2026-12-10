using Integrations.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Integrations.Infrastructure.Storage.Mapping;

internal sealed class IntegrationSyncJobConfiguration : IEntityTypeConfiguration<IntegrationSyncJob>
{
    public void Configure(EntityTypeBuilder<IntegrationSyncJob> builder)
    {
        builder.HasOne<IntegrationConnection>().WithMany().HasForeignKey(row => new { row.ConnectionId, row.OwnerAccountId })
            .HasPrincipalKey(row => new { row.Id, row.OwnerAccountId });
        builder.HasOne<IntegrationSyncConfig>().WithMany().HasForeignKey(row => new { row.SyncConfigId, row.ConnectionId })
            .HasPrincipalKey(row => new { row.Id, row.ConnectionId }).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(row => row.DeduplicationKey).IsUnique()
            .HasFilter("\"Status\" IN ('pending', 'running', 'retry_scheduled')").HasDatabaseName("UX_Jobs_ActiveDeduplication");
        builder.HasIndex(row => new { row.Status, row.NextRunAt, row.Priority });
        builder.HasIndex(row => new { row.OwnerAccountId, row.IdempotencyKey }).IsUnique()
            .HasFilter("\"IdempotencyKey\" IS NOT NULL");
        builder.Property(row => row.JobKind).HasMaxLength(32);
        builder.Property(row => row.FollowUpKind).HasMaxLength(32);
        builder.Property(row => row.Status).HasMaxLength(24);
        builder.Property(row => row.DeduplicationKey).HasMaxLength(255);
        builder.Property(row => row.IdempotencyKey).HasMaxLength(128);
        builder.Property(row => row.PayloadJson).HasColumnType("jsonb");
        builder.Property(row => row.ErrorCode).HasMaxLength(64);
        builder.Property(row => row.RowVersion).IsRowVersion();
    }
}
