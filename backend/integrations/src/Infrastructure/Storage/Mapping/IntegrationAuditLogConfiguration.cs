using Integrations.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Integrations.Infrastructure.Storage.Mapping;

internal sealed class IntegrationAuditLogConfiguration : IEntityTypeConfiguration<IntegrationAuditLog>
{
    public void Configure(EntityTypeBuilder<IntegrationAuditLog> builder)
    {
        builder.HasIndex(row => new { row.OwnerAccountId, row.OccurredAt }).IsDescending(false, true);
        builder.HasIndex(row => new { row.ConnectionId, row.OccurredAt });
        builder.Property(row => row.Action).HasMaxLength(64);
        builder.Property(row => row.Outcome).HasMaxLength(16);
        builder.Property(row => row.ErrorCode).HasMaxLength(64);
        builder.Property(row => row.MetadataJson).HasColumnType("jsonb");
    }
}
