using Integrations.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Integrations.Infrastructure.Storage.Mapping;

internal sealed class IntegrationOAuthStateConfiguration : IEntityTypeConfiguration<IntegrationOAuthState>
{
    public void Configure(EntityTypeBuilder<IntegrationOAuthState> builder)
    {
        builder.HasKey(row => row.StateHash);
        builder.HasIndex(row => row.ExpiresAt);
        builder.HasOne<IntegrationConnection>().WithMany()
            .HasForeignKey(row => new { row.ReconnectConnectionId, row.OwnerAccountId })
            .HasPrincipalKey(row => new { row.Id, row.OwnerAccountId }).OnDelete(DeleteBehavior.Cascade);
        builder.Property(row => row.StateHash).HasMaxLength(64);
        builder.Property(row => row.BrowserBindingHash).HasMaxLength(64);
        builder.Property(row => row.ProviderKey).HasMaxLength(64);
        builder.Property(row => row.RedirectPath).HasMaxLength(255);
        builder.Property(row => row.RequestedDirection).HasConversion<string>().HasMaxLength(32);
    }
}
