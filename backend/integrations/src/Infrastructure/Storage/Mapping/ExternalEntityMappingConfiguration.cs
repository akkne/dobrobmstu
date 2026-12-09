using Integrations.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Integrations.Infrastructure.Storage.Mapping;

internal sealed class ExternalEntityMappingConfiguration : IEntityTypeConfiguration<ExternalEntityMapping>
{
    public void Configure(EntityTypeBuilder<ExternalEntityMapping> builder)
    {
        builder.HasOne<IntegrationSyncConfig>().WithMany().HasForeignKey(row => new { row.SyncConfigId, row.OwnerAccountId })
            .HasPrincipalKey(row => new { row.Id, row.OwnerAccountId });
        builder.HasAlternateKey(row => new { row.Id, row.SyncConfigId });
        builder.HasIndex(row => new { row.SyncConfigId, row.ExternalEntityId }).IsUnique();
        builder.HasIndex(row => new { row.SyncConfigId, row.InternalEntityId }).IsUnique();
        builder.HasIndex(row => new { row.OwnerAccountId, row.InternalEntityId });
        builder.HasIndex(row => row.TombstonedAt).HasFilter("\"TombstonedAt\" IS NOT NULL");
        builder.Property(row => row.ExternalEntityId).HasMaxLength(512);
        builder.HasIndex(row => new { row.SyncConfigId, row.ExternalResourceHref }).HasFilter("\"ExternalResourceHref\" IS NOT NULL");
        builder.Property(row => row.ExternalResourceHref).HasMaxLength(512);
        builder.Property(row => row.ExternalETag).HasMaxLength(255);
        builder.Property(row => row.LastSyncedCanonicalHash).HasMaxLength(64);
        builder.Property(row => row.LastSyncedSnapshotJson).HasColumnType("jsonb");
    }
}
