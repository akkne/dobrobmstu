using Microsoft.EntityFrameworkCore;

namespace Notifications.Infrastructure;

internal sealed class NotificationDatabase(DbContextOptions<NotificationDatabase> options) : DbContext(options)
{
    public DbSet<Notice> Notices => Set<Notice>();
    public DbSet<PreferenceRow> Preferences => Set<PreferenceRow>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        var notice = model.Entity<Notice>();
        notice.HasIndex(n => new { n.RecipientId, n.EventId }).IsUnique();
        notice.HasIndex(n => new { n.State, n.NextAttempt });
        notice.HasIndex(n => new { n.RecipientId, n.DueAt });
        var prefs = model.Entity<PreferenceRow>();
        prefs.HasKey(p => p.UserId);
        prefs.Property(p => p.Revision).IsConcurrencyToken();
        prefs.Property(p => p.Rules).HasColumnType("jsonb");
    }
}
