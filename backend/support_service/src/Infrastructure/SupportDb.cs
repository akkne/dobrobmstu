using Microsoft.EntityFrameworkCore;
using SupportService.Domain;

namespace SupportService.Infrastructure;

public sealed class SupportDb(DbContextOptions<SupportDb> options) : DbContext(options)
{
    internal DbSet<Ticket> Tickets => Set<Ticket>();
    internal DbSet<OutboxMessage> Outbox => Set<OutboxMessage>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        var ticket = builder.Entity<Ticket>();
        ticket.ToTable("tickets");
        ticket.Property(x => x.Sequence).UseIdentityAlwaysColumn();
        ticket.HasIndex(x => x.Sequence).IsUnique();
        ticket.HasIndex(x => new { x.OwnerId, x.CommandId }).IsUnique().AreNullsDistinct(false);
        ticket.HasIndex(x => new { x.OwnerId, x.Sequence });
        ticket.HasIndex(x => new { x.Status, x.Sequence });
        ticket.Property(x => x.RequestHash).HasMaxLength(64);
        ticket.Property(x => x.Service).HasMaxLength(16);
        ticket.Property(x => x.Status).HasMaxLength(16);
        ticket.Property(x => x.Location).HasMaxLength(120);
        ticket.Property(x => x.Description).HasMaxLength(400);
        ticket.Property(x => x.ContactEmail).HasMaxLength(254);
        ticket.Property(x => x.Revision).IsConcurrencyToken();
        ticket.OwnsOne(x => x.Advice);

        var outbox = builder.Entity<OutboxMessage>();
        outbox.ToTable("outbox");
        outbox.Property(x => x.Topic).HasMaxLength(64);
        outbox.HasIndex(x => x.AvailableAt);
        outbox.HasOne<Ticket>().WithMany().HasForeignKey(x => x.TicketId);
    }
}
