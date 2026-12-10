using Microsoft.EntityFrameworkCore;

namespace Scheduling.Infrastructure;

public sealed class OutboxDispatcher(SchedulingDb db, IEventTransport transport, TimeProvider clock)
{
    public async Task<bool> SendNextAsync(CancellationToken ct)
    {
        if (!await db.Outbox.AnyAsync(x => x.PublishedAt == null, ct)) return false;
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.LockAsync("publisher", ct);
        var row = await db.Outbox.Where(x => x.PublishedAt == null).OrderBy(x => x.Sequence).FirstOrDefaultAsync(ct);
        if (row == null) return false;
        await transport.SendAsync($"{row.EntityType}/{row.EntityId}", row.Payload, ct);
        row.PublishedAt = clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return true;
    }
}
