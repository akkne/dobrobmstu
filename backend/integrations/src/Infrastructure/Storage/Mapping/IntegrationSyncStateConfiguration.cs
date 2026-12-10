using Integrations.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Integrations.Infrastructure.Storage.Mapping;

internal sealed class IntegrationSyncStateConfiguration : IEntityTypeConfiguration<IntegrationSyncState>
{
    public void Configure(EntityTypeBuilder<IntegrationSyncState> builder)
    {
        builder.HasKey(row => row.SyncConfigId);
        builder.HasOne<IntegrationSyncConfig>().WithOne().HasForeignKey<IntegrationSyncState>(row => row.SyncConfigId);
        builder.HasIndex(row => row.NextScheduledSyncAt);
        builder.Property(row => row.PaginationCheckpointJson).HasColumnType("jsonb");
        builder.Property(row => row.LastSyncStatsJson).HasColumnType("jsonb");
        builder.Property(row => row.RowVersion).IsRowVersion();
    }
}
