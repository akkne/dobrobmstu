using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using SupportService.Application;
using SupportService.Domain;

namespace SupportService.Infrastructure;

internal sealed class TicketStore(SupportDb db) : ITicketStore
{
    public Task<Ticket?> FindAsync(Guid id, Guid ownerId, CancellationToken ct) =>
        db.Tickets.SingleOrDefaultAsync(x => x.Id == id && x.OwnerId == ownerId, ct);

    public Task<Ticket?> FindCommandAsync(Guid? ownerId, Guid commandId, CancellationToken ct) =>
        db.Tickets.AsNoTracking().SingleOrDefaultAsync(x => x.OwnerId == ownerId && x.CommandId == commandId, ct);

    public async Task<TicketPage> ListAsync(Guid? ownerId, long cursor, int limit, CancellationToken ct)
    {
        var query = db.Tickets.AsNoTracking().Where(x => x.Sequence < cursor);
        query = ownerId.HasValue
            ? query.Where(x => x.OwnerId == ownerId && x.Status != SupportRules.Withdrawn)
            : query.Where(x => x.Status == SupportRules.Kept);
        var rows = await query.OrderByDescending(x => x.Sequence).Take(limit + 1).ToListAsync(ct);
        var next = rows.Count > limit ? rows[limit - 1].Sequence.ToString(CultureInfo.InvariantCulture) : null;
        return new TicketPage(rows.Take(limit).Select(TicketView.From).ToArray(), next);
    }

    public async Task<bool> InsertAsync(Ticket ticket, OutboxMessage request, CancellationToken ct)
    {
        db.Tickets.Add(ticket);
        db.Outbox.Add(request);
        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
        { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "IX_tickets_OwnerId_CommandId" })
        {
            db.ChangeTracker.Clear();
            return false;
        }
    }

    public async Task<bool> SaveAsync(OutboxMessage? message, CancellationToken ct)
    {
        if (message is not null) db.Outbox.Add(message);
        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateConcurrencyException)
        {
            db.ChangeTracker.Clear();
            return false;
        }
    }
}
