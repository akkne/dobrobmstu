using Integrations.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Integrations.Infrastructure.Storage.Mapping;

internal sealed class IntegrationOutboxMessageConfiguration : IEntityTypeConfiguration<IntegrationOutboxMessage>
{
    public void Configure(EntityTypeBuilder<IntegrationOutboxMessage> builder)
    {
        builder.HasIndex(row => row.CreatedAt).HasFilter("\"PublishedAt\" IS NULL");
        builder.Property(row => row.Topic).HasMaxLength(128);
        builder.Property(row => row.EventType).HasMaxLength(64);
        builder.Property(row => row.PayloadJson).HasColumnType("jsonb");
    }
}
