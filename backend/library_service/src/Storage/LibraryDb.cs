using Microsoft.EntityFrameworkCore;

namespace LibraryService.Storage;

public sealed class LibraryDb(DbContextOptions<LibraryDb> options) : DbContext(options)
{
    internal DbSet<Book> Books => Set<Book>();
    internal DbSet<OutboxMessage> Outbox => Set<OutboxMessage>();
    internal DbSet<RejectedCard> Rejections => Set<RejectedCard>();
    internal DbSet<CatalogGate> Gates => Set<CatalogGate>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        var books = model.Entity<Book>();
        books.Property(x => x.Record).HasColumnType("jsonb");
        books.Property(x => x.Metadata).HasColumnType("jsonb");

        var outbox = model.Entity<OutboxMessage>();
        outbox.HasKey(x => x.Sequence);
        outbox.Property(x => x.Payload).HasColumnType("jsonb");
        outbox.HasIndex(x => x.EventId).IsUnique();
        outbox.HasIndex(x => new { x.BookId, x.Version }).IsUnique();
        outbox.HasIndex(x => new { x.PublishedAt, x.Sequence });

        model.Entity<RejectedCard>().HasKey(x => x.Key);
        model.Entity<CatalogGate>().HasData(new CatalogGate { Id = CatalogGate.Writer },
            new CatalogGate { Id = CatalogGate.Publisher });
    }

    internal Task LockAsync(int id, CancellationToken ct) =>
        Gates.Where(x => x.Id == id).ExecuteUpdateAsync(set => set.SetProperty(x => x.Owner, Guid.NewGuid()), ct);
}
