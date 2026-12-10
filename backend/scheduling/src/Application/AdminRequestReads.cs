using Microsoft.EntityFrameworkCore;
using Scheduling.Domain;
using Scheduling.Infrastructure;

namespace Scheduling.Application;

public sealed class AdminRequestReads(SchedulingDb db, ScheduleReads schedule, TimeProvider clock)
{
    public async Task<object> ListAsync(string? status, string? kind, string? room, int skip, int limit, CancellationToken ct)
    {
        if (status is not (null or "" or "pending" or "approved" or "rejected" or "conflict" or "cancelled") ||
            kind is not (null or "" or "booking" or "transfer") || room is { Length: > 128 }) throw Fault.Invalid();

        var query = db.Requests.AsNoTracking();
        if (!string.IsNullOrEmpty(status)) query = query.Where(x => x.Status == status);
        if (!string.IsNullOrEmpty(kind)) query = query.Where(x => x.Kind == kind);
        if (!string.IsNullOrEmpty(room))
        {
            var term = "%" + room.Replace("!", "!!").Replace("%", "!%").Replace("_", "!_") + "%";
            query = query.Where(x => EF.Functions.ILike(x.RoomId, term, "!") ||
                db.Rooms.Any(r => r.Id == x.RoomId && EF.Functions.ILike(r.Label, term, "!")));
        }

        var rows = await query.OrderBy(x => x.CreatedAt == null).ThenBy(x => x.CreatedAt).ThenBy(x => x.Id)
            .Skip(skip).Take(limit + 1)
            .Select(x => new
            {
                Request = x,
                Room = db.Rooms.Where(room => room.Id == x.RoomId).Select(room => room.Label).FirstOrDefault()
            }).ToArrayAsync(ct);
        return new
        {
            items = rows.Take(limit).Select(x => new { request = RequestView.From(x.Request), x.Request.CreatedAt, x.Room }),
            nextCursor = rows.Length > limit ? skip + limit : (int?)null,
            updatedAt = clock.GetUtcNow()
        };
    }

    public async Task<object> OverviewAsync(int days, CancellationToken ct)
    {
        if (days is not (1 or 7 or 30)) throw Fault.Invalid();
        var now = clock.GetUtcNow();
        var from = now.AddDays(-days);
        var previousFrom = from.AddDays(-days);
        var pending = db.Requests.AsNoTracking().Where(x => x.Status == "pending");
        var snapshot = await pending.GroupBy(_ => 1).Select(g => new
        {
            Count = g.Count(),
            OldestAt = g.Min(x => x.CreatedAt),
            UnknownAge = g.Count(x => x.CreatedAt == null)
        }).SingleOrDefaultAsync(ct);
        var decisions = await db.Requests.AsNoTracking().Where(x => x.DecidedAt >= previousFrom && x.DecidedAt < now)
            .GroupBy(x => new { x.Kind, x.Status, Previous = x.DecidedAt < from })
            .Select(g => new { g.Key.Kind, g.Key.Status, g.Key.Previous, Count = g.Count() }).ToArrayAsync(ct);

        return new
        {
            updatedAt = now,
            from,
            previousFrom,
            pending = snapshot?.Count ?? 0,
            oldestAt = snapshot?.OldestAt,
            unknownAge = snapshot?.UnknownAge ?? 0,
            current = decisions.Where(x => !x.Previous),
            previous = decisions.Where(x => x.Previous)
        };
    }

    public async Task<object> OccupancyAsync(Actor actor, Guid id, CancellationToken ct)
    {
        var request = await schedule.RequestAsync(actor, id, ct);
        return await schedule.RoomScheduleAsync(request.RoomId, new(request.StartsAt, request.EndsAt), 0, 100, ct);
    }
}
