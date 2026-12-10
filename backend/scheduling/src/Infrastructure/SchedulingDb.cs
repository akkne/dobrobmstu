using Microsoft.EntityFrameworkCore;
using Scheduling.Domain;

namespace Scheduling.Infrastructure;

public sealed class SchedulingDb(DbContextOptions<SchedulingDb> options) : DbContext(options)
{
    public DbSet<Lesson> Lessons => Set<Lesson>();
    public DbSet<RoomRequest> Requests => Set<RoomRequest>();
    public DbSet<RoomCard> Rooms => Set<RoomCard>();
    public DbSet<Gate> Gates => Set<Gate>();
    public DbSet<CommandReceipt> Receipts => Set<CommandReceipt>();
    public DbSet<OutboxEvent> Outbox => Set<OutboxEvent>();
    public DbSet<CatalogScheduleEntry> CatalogScheduleEntries => Set<CatalogScheduleEntry>();
    public DbSet<CatalogScheduleSnapshot> CatalogScheduleSnapshots => Set<CatalogScheduleSnapshot>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<Gate>().HasData(new Gate { Id = "commands" }, new Gate { Id = "publisher" });
        model.Entity<Lesson>().HasIndex(x => new { x.SeriesId, x.RecurrenceAt }).IsUnique();
        model.Entity<Lesson>().HasIndex(x => x.GroupIds).HasMethod("gin");
        model.Entity<Lesson>().HasIndex(x => new { x.TeacherAccountId, x.Status, x.StartsAt, x.Id });
        model.Entity<Lesson>().HasIndex(x => new { x.RoomId, x.StartsAt, x.EndsAt });
        model.Entity<RoomRequest>().HasIndex(x => new { x.RoomId, x.Status, x.StartsAt, x.EndsAt });
        model.Entity<RoomRequest>().HasIndex(x => new { x.Status, x.CreatedAt, x.Id });
        model.Entity<RoomRequest>().HasIndex(x => x.DecidedAt);
        model.Entity<CommandReceipt>().HasKey(x => new { x.Actor, x.Key });
        model.Entity<OutboxEvent>().HasKey(x => x.Sequence);
        model.Entity<OutboxEvent>().HasIndex(x => x.EventId).IsUnique();
        model.Entity<OutboxEvent>().HasIndex(x => new { x.EntityType, x.EntityId, x.EntityVersion }).IsUnique();
        model.Entity<OutboxEvent>().HasIndex(x => new { x.PublishedAt, x.Sequence });
        model.Entity<CatalogScheduleEntry>().HasKey(x => x.Id);
        model.Entity<CatalogScheduleEntry>().HasIndex(x => new { x.GroupName, x.StartsAt });
        model.Entity<CatalogScheduleEntry>().HasIndex(x => x.GroupUrlId);
        model.Entity<CatalogScheduleEntry>().HasIndex(x => x.TeacherIds).HasMethod("gin");
        model.Entity<CatalogScheduleSnapshot>().Property(x => x.Payload).HasColumnType("jsonb");
    }

    // UPDATE acquires a PostgreSQL row lock that lasts through transaction commit.
    public Task<int> LockAsync(string id, CancellationToken ct) =>
        Gates.Where(x => x.Id == id).ExecuteUpdateAsync(set => set.SetProperty(x => x.Version, x => x.Version + 1), ct);
}
