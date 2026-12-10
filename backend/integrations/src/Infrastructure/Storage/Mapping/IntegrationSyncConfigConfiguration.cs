using Integrations.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Integrations.Infrastructure.Storage.Mapping;

internal sealed class IntegrationSyncConfigConfiguration : IEntityTypeConfiguration<IntegrationSyncConfig>
{
    public void Configure(EntityTypeBuilder<IntegrationSyncConfig> builder)
    {
        builder.HasOne<IntegrationConnection>().WithMany().HasForeignKey(row => new { row.ConnectionId, row.OwnerAccountId })
            .HasPrincipalKey(row => new { row.Id, row.OwnerAccountId });
        builder.HasOne<ExternalResource>().WithOne().HasForeignKey<IntegrationSyncConfig>(row => new { row.ExternalResourceId, row.ConnectionId })
            .HasPrincipalKey<ExternalResource>(row => new { row.Id, row.ConnectionId });
        builder.HasAlternateKey(row => new { row.Id, row.ConnectionId });
        builder.HasAlternateKey(row => new { row.Id, row.OwnerAccountId });
        builder.Property(row => row.InternalTargetKind).HasMaxLength(32);
        builder.Property(row => row.InternalTargetId).HasMaxLength(64);
        builder.Property(row => row.Direction).HasConversion<string>().HasMaxLength(32);
        builder.Property(row => row.ConflictPolicy).HasConversion<string>().HasMaxLength(32);
        builder.Property(row => row.Version).IsConcurrencyToken();
    }
}
