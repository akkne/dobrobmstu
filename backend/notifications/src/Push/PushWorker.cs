using Microsoft.EntityFrameworkCore;
using Npgsql;
using Notifications.Infrastructure;

namespace Notifications.Push;

internal sealed class PushWorker(IServiceScopeFactory scopes, TimeProvider clock,
    ILogger<PushWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5), clock);
        do
        {
            try
            {
                await DispatchAsync(ct);
            }
            catch (Exception error) when (!ct.IsCancellationRequested && error is DbUpdateException or NpgsqlException)
            {
                logger.LogWarning("Mobile push database operation failed: {Category}", error.GetType().Name);
            }
        } while (await timer.WaitForNextTickAsync(ct));
    }

    private async Task DispatchAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<NotificationDatabase>();
        var provider = scope.ServiceProvider.GetRequiredService<ExpoPushClient>();
        var now = clock.GetUtcNow();
        var jobs = await (
            from notice in db.Notices.AsNoTracking()
            join device in db.PushDevices.AsNoTracking() on notice.RecipientId equals device.UserId
            where notice.Visible && notice.DueAt <= now && notice.ExpiresAt > now && notice.ReadAt == null
                && notice.DueAt >= device.RegisteredAt && device.ExpiresAt > now
                && !db.PushDeliveries.Any(job => job.NoticeId == notice.Id && job.DeviceId == device.Id)
            orderby notice.DueAt
            select new { Notice = notice, Device = device }
        ).Take(50).ToListAsync(ct);
        foreach (var job in jobs)
        {
            var delivery = new PushDelivery { NoticeId = job.Notice.Id, DeviceId = job.Device.Id, ClaimedAt = now };
            db.PushDeliveries.Add(delivery);
            try
            {
                await db.SaveChangesAsync(ct);
            }
            catch (DbUpdateException error) when (error.InnerException is PostgresException
                { SqlState: PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.ForeignKeyViolation })
            {
                db.Entry(delivery).State = EntityState.Detached;
                continue;
            }

            var stillCurrent = await db.PushDevices.AnyAsync(d => d.Id == job.Device.Id &&
                d.UserId == job.Device.UserId && d.Token == job.Device.Token, ct);
            var result = stillCurrent ? await provider.SendAsync(job.Device, job.Notice, ct) : new PushResult("obsolete");
            delivery.TicketId = result.TicketId;
            delivery.Result = result.Code;
            await db.SaveChangesAsync(ct);
            db.Entry(delivery).State = EntityState.Detached;
            if (result.Code == "unregistered")
                await db.PushDevices.Where(d => d.Id == job.Device.Id && d.Token == job.Device.Token)
                    .ExecuteDeleteAsync(ct);
            logger.LogInformation("Mobile push for {Notice}: {Result}", job.Notice.Id, result.Code);
        }

        await ReadReceiptsAsync(db, provider, now, ct);
    }

    private async Task ReadReceiptsAsync(NotificationDatabase db, ExpoPushClient provider, DateTimeOffset now, CancellationToken ct)
    {
        var ready = now.AddMinutes(-15);
        var expired = now.AddDays(-1);
        var tickets = await db.PushDeliveries.AsNoTracking()
            .Where(item => item.Result == "accepted" && item.TicketId != null && item.ClaimedAt <= ready && item.ClaimedAt > expired)
            .Select(item => new { item.TicketId, item.NoticeId, item.DeviceId }).Take(100).ToListAsync(ct);
        if (tickets.Count == 0) return;
        var receipts = await provider.ReceiptsAsync(tickets.Select(item => item.TicketId!).ToArray(), ct);
        foreach (var ticket in tickets)
        {
            if (!receipts.TryGetValue(ticket.TicketId!, out var code)) continue;
            await db.PushDeliveries.Where(item => item.DeviceId == ticket.DeviceId && item.NoticeId == ticket.NoticeId &&
                item.TicketId == ticket.TicketId && item.Result == "accepted")
                .ExecuteUpdateAsync(set => set.SetProperty(item => item.Result, code), ct);
            logger.LogInformation("Mobile push receipt for {Notice}: {Result}", ticket.NoticeId, code);
        }
    }
}
