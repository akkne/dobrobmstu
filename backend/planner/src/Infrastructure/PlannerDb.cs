using Microsoft.EntityFrameworkCore;

namespace PersonalPlanner;

public sealed class PlannerDb(DbContextOptions<PlannerDb> options) : DbContext(options)
{
    public DbSet<PlannerEntry> Entries => Set<PlannerEntry>();
    public DbSet<OutboxMessage> Outbox => Set<OutboxMessage>();
    public DbSet<EventReceipt> EventReceipts => Set<EventReceipt>();
    public DbSet<Confirmation> Confirmations => Set<Confirmation>();
    public DbSet<TransactionGate> Gates => Set<TransactionGate>();
    public DbSet<LessonMaterials> LessonMaterials => Set<LessonMaterials>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        var entry = model.Entity<PlannerEntry>();
        entry.Property(e => e.Revision).IsConcurrencyToken();
        entry.Property(e => e.Payload).HasColumnType("jsonb");
        entry.HasIndex(e => new { e.OwnerId, e.Kind, e.Removed, e.Id });
        entry.HasIndex(e => new { e.Kind, e.GroupId, e.Removed });
        entry.HasIndex(e => new { e.Kind, e.OfferingId, e.Removed });
        entry.HasIndex(e => new { e.Kind, e.Removed, e.DueAt });
        entry.HasIndex(e => new { e.TargetId, e.OwnerId, e.Kind });
        var message = model.Entity<OutboxMessage>();
        message.HasKey(m => m.Sequence);
        message.HasIndex(m => m.EventId).IsUnique();
        message.HasIndex(m => new { m.EntityId, m.EntityVersion }).IsUnique();
        message.HasIndex(m => new { m.PublishedAt, m.Sequence });
        message.Property(m => m.Envelope).HasColumnType("jsonb");
        var receipt = model.Entity<EventReceipt>();
        receipt.HasKey(r => new { r.OwnerId, r.Operation, r.Key });
        receipt.Property(r => r.Result).HasColumnType("jsonb");
        model.Entity<Confirmation>().HasKey(c => new { c.OwnerId, c.Key });
        var materials = model.Entity<LessonMaterials>();
        materials.HasKey(x => x.LessonId);
        materials.Property(x => x.LessonId).HasMaxLength(128);
        materials.Property(x => x.Topic).HasMaxLength(200);
        materials.Property(x => x.Description).HasMaxLength(4000);
        materials.Property(x => x.Homework).HasMaxLength(4000);
        materials.Property(x => x.Revision).IsConcurrencyToken();
        model.Entity<TransactionGate>().HasData(new TransactionGate { Id = 1 }, new TransactionGate { Id = 2 });
    }
}
