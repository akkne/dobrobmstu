using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Scheduling.Infrastructure;

namespace Scheduling.Application;

public static class ScheduleDataOverview
{
    public static async Task<object> ReadAsync(SchedulingDb db, TimeProvider clock, CancellationToken ct)
    {
        var last = await db.Outbox.AsNoTracking().Where(x => x.EntityType == "lesson")
            .OrderByDescending(x => x.Sequence).Select(x => x.Payload).FirstOrDefaultAsync(ct);
        var pending = db.Outbox.Where(x => x.PublishedAt == null);
        var oldest = await pending.OrderBy(x => x.Sequence).Select(x => x.Payload).FirstOrDefaultAsync(ct);
        return new
        {
            updatedAt = clock.GetUtcNow(),
            lastChange = ReadInstant(last),
            lastImportAt = await db.CatalogScheduleSnapshots.MaxAsync(x => (DateTimeOffset?)x.ImportedAt, ct),
            oldestPendingAt = ReadInstant(oldest),
            pending = await pending.CountAsync(ct),
            scheduled = await db.Lessons.CountAsync(x => x.Status == "scheduled", ct)
        };
    }

    private static DateTimeOffset? ReadInstant(string? payload)
    {
        if (payload is null) return null;
        using var json = JsonDocument.Parse(payload);
        return json.RootElement.TryGetProperty("occurredAt", out var value) && value.TryGetDateTimeOffset(out var at)
            ? at : null;
    }
}
