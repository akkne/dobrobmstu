using Integrations.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Integrations.Infrastructure.Storage.Mapping;

internal sealed class IntegrationWebhookSubscriptionConfiguration : IEntityTypeConfiguration<IntegrationWebhookSubscription>
{
    public void Configure(EntityTypeBuilder<IntegrationWebhookSubscription> builder)
    {
        builder.HasOne<IntegrationSyncConfig>().WithMany()
            .HasForeignKey(row => new { row.SyncConfigId, row.ConnectionId })
            .HasPrincipalKey(row => new { row.Id, row.ConnectionId });
        builder.HasIndex(row => row.ExpiresAt);
        builder.HasIndex(row => row.RenewAfterAt);
        builder.Property(row => row.ProviderKey).HasMaxLength(64);
        builder.Property(row => row.ExternalResourceId).HasMaxLength(255);
        builder.Property(row => row.VerifierTokenHash).HasMaxLength(64);
        builder.Property(row => row.Status).HasMaxLength(24);
        builder.Property(row => row.RowVersion).IsRowVersion();
    }
}
