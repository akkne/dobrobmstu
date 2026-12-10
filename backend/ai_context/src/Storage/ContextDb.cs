using AiContext.Library;
using Microsoft.EntityFrameworkCore;

namespace AiContext.Storage;

public sealed class ContextDb(DbContextOptions<ContextDb> options) : DbContext(options)
{
    public DbSet<HistoryEntry> History => Set<HistoryEntry>();
    public DbSet<Projection> Projections => Set<Projection>();
    public DbSet<IndexJob> IndexJobs => Set<IndexJob>();
    public DbSet<RejectedDelivery> Rejected => Set<RejectedDelivery>();

    public DbSet<LibraryEntry> LibraryRecords => Set<LibraryEntry>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        var library = model.Entity<LibraryEntry>();
        library.HasKey(x => x.Id);
        library.Property(x => x.Id).ValueGeneratedNever();
        library.Property(x => x.Metadata).HasColumnType("jsonb");
        library.HasIndex(x => x.SourceUrl).IsUnique();
        library.HasIndex(x => x.Isbn).IsUnique();
        var history = model.Entity<HistoryEntry>();
        history.HasKey(x => x.EventId);
        history.HasIndex(x => new { x.Source, x.EntityType, x.EntityId, x.EntityVersion }).IsUnique();
        history.HasIndex(x => x.OccurredAt);
        history.Property(x => x.Facts).HasColumnType("jsonb");
        var projection = model.Entity<Projection>();
        projection.HasKey(x => new { x.Source, x.EntityType, x.EntityId });
        projection.Property(x => x.Facts).HasColumnType("jsonb");
        var jobs = model.Entity<IndexJob>();
        jobs.HasKey(x => new { x.Source, x.EntityType, x.EntityId });
        jobs.HasIndex(x => x.AvailableAt);
        model.Entity<RejectedDelivery>().HasKey(x => new { x.Topic, x.Partition, x.Offset });
    }
}
