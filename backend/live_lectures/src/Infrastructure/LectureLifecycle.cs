using Microsoft.EntityFrameworkCore;

namespace LiveLectures;

public sealed class LectureLifecycle(IDbContextFactory<LectureDb> factory, RoomStore store, IMediaControl media, IChatBarrier chat,
    IHostApplicationLifetime lifetime, ILogger<LectureLifecycle> log) : BackgroundService
{
    private volatile bool ready;
    public bool Ready => ready;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await using var db = await factory.CreateDbContextAsync(stoppingToken);
            await db.Database.MigrateAsync(stoppingToken);
            // PostgreSQL keeps this row locked for the controller lifetime and releases it on disconnect.
            await using var leadership = await db.Database.BeginTransactionAsync(stoppingToken);
            await db.ControllerLocks.Where(x => x.Id == 1).ExecuteUpdateAsync(s => s.SetProperty(x => x.Held, true), stoppingToken);
            while (!stoppingToken.IsCancellationRequested)
            {
                try { await media.RecoverAsync(stoppingToken); break; }
                catch (Exception) when (!stoppingToken.IsCancellationRequested)
                {
                    log.LogWarning("Media recovery pending");
                    await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
                }
            }
            while (!stoppingToken.IsCancellationRequested)
            {
                await db.ControllerLocks.AsNoTracking().SingleAsync(stoppingToken);
                await ExpireAsync(stoppingToken);
                await ApplyAsync(stoppingToken);
                ready = true;
                await Task.Delay(TimeSpan.FromSeconds(1), stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
        catch (Exception ex)
        {
            log.LogError("Controller stopped: {Failure}", ex.GetType().Name);
            lifetime.StopApplication();
        }
        finally { ready = false; }
    }

    private Task<bool> ExpireAsync(CancellationToken ct) => store.WriteAsync(async (db, now, token) =>
    {
        var rooms = await db.LiveRooms.Where(r => r.State == "live" && (r.HostDeadlineAt <= now ||
            db.RoomMembers.Any(m => m.RoomId == r.Id && m.State == "present" && m.ExpiresAt <= now))).ToListAsync(token);
        foreach (var room in rooms)
        {
            if (room.HostDeadlineAt <= now) RoomStore.Revoke(db, room, null, "end", now);
            else foreach (var member in await db.RoomMembers.Where(m => m.RoomId == room.Id && m.State == "present" && m.ExpiresAt <= now).ToListAsync(token))
                    RoomStore.Revoke(db, room, member, "expire", now);
        }
        return true;
    }, ct);

    private async Task ApplyAsync(CancellationToken ct)
    {
        await using var db = await factory.CreateDbContextAsync(ct);
        var pending = await db.AccessChanges.AsNoTracking().Where(c => !c.ChatApplied || !c.MediaApplied)
            .OrderBy(c => c.RoomId).ThenBy(c => c.Revision).ToListAsync(ct);
        foreach (var group in pending.GroupBy(c => c.RoomId))
        {
            bool chatInOrder = true;
            foreach (var change in group)
            {
                bool closed = change.Kind == "end";
                var chatTask = !change.ChatApplied && chatInOrder
                    ? AttemptAsync(t => chat.ApplyAsync(change.RoomId, change.Revision, closed, t), ct)
                    : Task.FromResult(change.ChatApplied);
                var mediaTask = !change.MediaApplied
                    ? AttemptAsync(t => media.CloseAsync(change.RoomId, change.TargetAdmissionId, t), ct)
                    : Task.FromResult(true);
                await Task.WhenAll(chatTask, mediaTask);
                chatInOrder = await chatTask;
                var mediaDone = await mediaTask;
                if (change.ChatApplied == chatInOrder && change.MediaApplied == mediaDone) continue;
                await store.WriteAsync(async (write, now, token) =>
                {
                    var current = await write.AccessChanges.FindAsync([change.RoomId, change.Revision], token);
                    current!.ChatApplied = chatInOrder;
                    current.MediaApplied = mediaDone;
                    if (current.ChatApplied && current.MediaApplied)
                    {
                        if (closed)
                        {
                            var room = await write.LiveRooms.FindAsync([change.RoomId], token);
                            room!.State = "ended";
                            room.EndedAt = now;
                        }
                        else if (change.Kind == "remove")
                        {
                            var member = await write.RoomMembers.SingleOrDefaultAsync(m => m.RoomId == change.RoomId &&
                                m.AdmissionId == change.TargetAdmissionId && m.State == "removing", token);
                            if (member != null) member.State = "removed";
                        }
                    }
                    return true;
                }, ct);
            }
        }
    }

    private async Task<bool> AttemptAsync(Func<CancellationToken, Task> action, CancellationToken ct)
    {
        using var budget = CancellationTokenSource.CreateLinkedTokenSource(ct);
        budget.CancelAfter(TimeSpan.FromSeconds(5));
        try { await action(budget.Token); return true; }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            log.LogWarning("Access change pending: {Failure}", ex.GetType().Name);
            return false;
        }
    }
}
