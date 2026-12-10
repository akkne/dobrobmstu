using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Integrations.Infrastructure.Storage.Mapping;

internal sealed class IntegrationCommandReceiptConfiguration : IEntityTypeConfiguration<IntegrationCommandReceipt>
{
    public void Configure(EntityTypeBuilder<IntegrationCommandReceipt> builder)
    {
        builder.HasKey(row => new { row.OwnerAccountId, row.Key });
        builder.HasIndex(row => row.ExpiresAt);
        builder.Property(row => row.RowVersion).IsRowVersion();
        builder.Property(row => row.Key).HasMaxLength(128);
        builder.Property(row => row.KeyId).HasMaxLength(64);
    }
}
