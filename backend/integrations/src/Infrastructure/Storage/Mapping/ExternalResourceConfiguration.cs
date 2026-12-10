using Integrations.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Integrations.Infrastructure.Storage.Mapping;

internal sealed class ExternalResourceConfiguration : IEntityTypeConfiguration<ExternalResource>
{
    public void Configure(EntityTypeBuilder<ExternalResource> builder)
    {
        builder.HasOne<IntegrationConnection>().WithMany().HasForeignKey(row => row.ConnectionId);
        builder.HasAlternateKey(row => new { row.Id, row.ConnectionId });
        builder.HasIndex(row => new { row.ConnectionId, row.ExternalResourceId }).IsUnique();
        builder.Property(row => row.ExternalResourceId).HasMaxLength(512);
        builder.Property(row => row.DisplayName).HasMaxLength(255);
        builder.Property(row => row.TimeZone).HasMaxLength(100);
        builder.Property(row => row.AccessRole).HasConversion<string>().HasMaxLength(32);
    }
}
