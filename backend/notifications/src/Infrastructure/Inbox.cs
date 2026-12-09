using IsolationLevel = System.Data.IsolationLevel;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Notifications.Domain;

namespace Notifications.Infrastructure;

internal sealed class Inbox(NotificationDatabase db, TimeProvider clock)
{
    public async Task<Preferences> ReadAsync(Guid user, CancellationToken ct)
    {
        var row = await db.Preferences.AsNoTracking().SingleOrDefaultAsync(p => p.UserId == user, ct);
        return row == null ? Preferences.Initial :
            new(row.Revision, JsonSerializer.Deserialize<Dictionary<string, Rule>>(row.Rules)!);
    }

    public async Task<bool> ReplaceAsync(Guid user, Preferences input, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var row = await db.Preferences.FindAsync([user], ct);
        if ((row?.Revision ?? 0) != input.Revision)
            return false;
        if (row == null)
        {
            row = new PreferenceRow { UserId = user, Rules = "" };
            db.Preferences.Add(row);
        }
        row.Revision++;
        row.Rules = JsonSerializer.Serialize(input.Types);
        var now = clock.GetUtcNow();
        var pending = await db.Notices.Where(n => n.RecipientId == user && n.ExpiresAt > now &&
            (n.State == "pending" || n.State == "queued" || n.State == "muted")).ToListAsync(ct);
        foreach (var notice in pending)
            notice.Schedule(input.Types[notice.Type]);
        try
        {
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return true;
        }
        catch (Exception error) when (error is DbUpdateConcurrencyException || IsConflict(error))
        {
            return false;
        }
    }

    public async Task ReceiveAsync(StudyEvent message, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        if (await db.Notices.AnyAsync(n => n.RecipientId == message.RecipientId && n.EventId == message.EventId, ct))
            return;
        var prefs = await ReadAsync(message.RecipientId, ct);
        var rule = prefs.Types[message.Type];
        if (prefs.Revision == 0 && message.DefaultLeadMinutes is int minutes)
            rule = rule with { LeadMinutes = minutes };
        var notice = new Notice
        {
            Id = Guid.NewGuid(),
            EventId = message.EventId,
            RecipientId = message.RecipientId,
            Type = message.Type,
            Text = message.Text,
            Group = message.Group,
            SourceRef = message.SourceRef,
            CreatedAt = clock.GetUtcNow(),
            ScheduledAt = message.ScheduledAt?.ToUniversalTime(),
            ExpiresAt = message.ExpiresAt.ToUniversalTime(),
            State = "pending"
        };
        notice.Schedule(rule);
        if (notice.ExpiresAt <= notice.CreatedAt)
        {
            notice.Visible = false;
            notice.State = "expired";
        }
        db.Notices.Add(notice);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public Task<int> CompleteAsync(DeliveryResult result, CancellationToken ct)
    {
        var next = clock.GetUtcNow().AddSeconds(Math.Clamp(result.RetryAfter, 2, 86400));
        return db.Notices.Where(n => n.Id == result.Id && n.Attempt == result.Attempt && n.State == "sending")
            .ExecuteUpdateAsync(s => s.SetProperty(n => n.State, result.Status == "retry" ? "pending" : result.Status)
                .SetProperty(n => n.Visible, n => n.Visible && result.Status != "obsolete")
                .SetProperty(n => n.NextAttempt, next), ct);
    }

    private static bool IsConflict(Exception error) =>
        error.GetBaseException() is PostgresException { SqlState: "23505" or "40001" };
}
