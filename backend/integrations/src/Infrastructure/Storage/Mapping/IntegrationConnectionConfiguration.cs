using Integrations.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Integrations.Infrastructure.Storage.Mapping;

internal sealed class IntegrationConnectionConfiguration : IEntityTypeConfiguration<IntegrationConnection>
{
    public void Configure(EntityTypeBuilder<IntegrationConnection> builder)
    {
        builder.HasAlternateKey(row => new { row.Id, row.OwnerAccountId });
        builder.HasIndex(row => new { row.OwnerAccountId, row.ProviderKey, row.ExternalAccountId })
            .IsUnique().HasFilter("\"Status\" <> 'Disconnected'");
        builder.HasIndex(row => new { row.OwnerAccountId, row.Status });
        builder.Property(row => row.ProviderKey).HasMaxLength(64);
        builder.Property(row => row.Category).HasConversion<string>().HasMaxLength(32);
        builder.Property(row => row.Status).HasConversion<string>().HasMaxLength(32);
        builder.Property(row => row.ExternalAccountId).HasMaxLength(255);
        builder.Property(row => row.ExternalAccountLabel).HasMaxLength(255);
        builder.Property(row => row.LastErrorCode).HasMaxLength(64);
        builder.Property(row => row.RowVersion).IsRowVersion();
    }
}
