using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Integrations.Infrastructure.Storage.Mapping;

internal sealed class IntegrationCalendarEventConfiguration : IEntityTypeConfiguration<IntegrationCalendarEvent>
{
    public void Configure(EntityTypeBuilder<IntegrationCalendarEvent> builder)
    {
        builder.HasIndex(row => new { row.OwnerAccountId, row.TargetSyncConfigId });
        // Detached events survive connection removal and are never selected for outbound synchronization.
        builder.HasOne<IntegrationSyncConfig>().WithMany().HasForeignKey(row => row.TargetSyncConfigId)
            .OnDelete(DeleteBehavior.SetNull);
        builder.Property(row => row.EventJson).HasColumnType("jsonb");
        builder.Property(row => row.Revision).IsConcurrencyToken();
    }
}
