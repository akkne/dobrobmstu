using Integrations.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Integrations.Infrastructure.Storage.Mapping;

internal sealed class IntegrationCredentialConfiguration : IEntityTypeConfiguration<IntegrationCredential>
{
    public void Configure(EntityTypeBuilder<IntegrationCredential> builder)
    {
        builder.HasKey(row => row.ConnectionId);
        builder.HasOne<IntegrationConnection>().WithOne().HasForeignKey<IntegrationCredential>(row => row.ConnectionId);
        builder.Property(row => row.MasterKeyId).HasMaxLength(64);
        builder.Property(row => row.Version).IsConcurrencyToken();
    }
}
