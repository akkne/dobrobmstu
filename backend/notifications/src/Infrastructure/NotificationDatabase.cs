using Microsoft.EntityFrameworkCore;
using Notifications.Push;

namespace Notifications.Infrastructure;

internal sealed class NotificationDatabase(DbContextOptions<NotificationDatabase> options) : DbContext(options)
{
    public DbSet<Notice> Notices => Set<Notice>();
    public DbSet<PreferenceRow> Preferences => Set<PreferenceRow>();

    public DbSet<PushDevice> PushDevices => Set<PushDevice>();
    public DbSet<PushDelivery> PushDeliveries => Set<PushDelivery>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        var notice = model.Entity<Notice>();
        notice.HasIndex(n => new { n.RecipientId, n.EventId }).IsUnique();
        notice.HasIndex(n => new { n.State, n.NextAttempt });
        notice.HasIndex(n => new { n.RecipientId, n.DueAt });
        notice.HasIndex(n => n.CreatedAt);
        notice.HasIndex(n => n.DeliveredAt);
        var devices = model.Entity<PushDevice>();
        devices.HasIndex(d => d.Token).IsUnique();
        devices.HasIndex(d => new { d.UserId, d.ExpiresAt });
        devices.Property(d => d.Token).HasMaxLength(PushDeviceInput.MaximumTokenLength);
        var deliveries = model.Entity<PushDelivery>();
        deliveries.HasKey(d => new { d.NoticeId, d.DeviceId });
        deliveries.HasIndex(d => new { d.Result, d.ClaimedAt });
        deliveries.HasOne<Notice>().WithMany().HasForeignKey(d => d.NoticeId);
        deliveries.HasOne<PushDevice>().WithMany().HasForeignKey(d => d.DeviceId);
        var prefs = model.Entity<PreferenceRow>();
        prefs.HasKey(p => p.UserId);
        prefs.Property(p => p.Revision).IsConcurrencyToken();
        prefs.Property(p => p.Rules).HasColumnType("jsonb");
    }
}
