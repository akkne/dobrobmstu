using Integrations.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Integrations.Infrastructure.Storage.Mapping;

internal sealed class IntegrationConflictConfiguration : IEntityTypeConfiguration<IntegrationConflict>
{
    public void Configure(EntityTypeBuilder<IntegrationConflict> builder)
    {
        builder.HasOne<IntegrationSyncConfig>().WithMany().HasForeignKey(row => new { row.SyncConfigId, row.OwnerAccountId })
            .HasPrincipalKey(row => new { row.Id, row.OwnerAccountId });
        builder.HasOne<ExternalEntityMapping>().WithMany().HasForeignKey(row => new { row.MappingId, row.SyncConfigId })
            .HasPrincipalKey(row => new { row.Id, row.SyncConfigId }).OnDelete(DeleteBehavior.Cascade);
        builder.HasIndex(row => new { row.OwnerAccountId, row.CreatedAt });
        builder.Property(row => row.ConflictType).HasMaxLength(48);
        builder.Property(row => row.Status).HasMaxLength(32);
        builder.Property(row => row.AppliedPolicy).HasConversion<string>().HasMaxLength(32);
        builder.Property(row => row.BaseSnapshotJson).HasColumnType("jsonb");
        builder.Property(row => row.InternalSnapshotJson).HasColumnType("jsonb");
        builder.Property(row => row.ExternalSnapshotJson).HasColumnType("jsonb");
        builder.Property(row => row.RowVersion).IsRowVersion();
    }
}
