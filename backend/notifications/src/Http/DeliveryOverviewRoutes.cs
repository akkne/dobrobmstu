using Microsoft.EntityFrameworkCore;
using Notifications.Application;
using Notifications.Infrastructure;

namespace Notifications.Http;

internal static class DeliveryOverviewRoutes
{
    internal static void MapDeliveryOverview(this WebApplication app)
    {
        app.MapGet("/health/ready", async (NotificationDatabase db, CancellationToken ct) =>
            await db.Database.CanConnectAsync(ct) ? Results.Ok() : Results.StatusCode(503));

        var api = app.MapGroup("/api/v1/admin/delivery").AddEndpointFilter<SessionFilter>();
        api.AddEndpointFilter((context, next) => context.HttpContext.Items["role"] is "admin"
            ? next(context) : ValueTask.FromResult<object?>(Results.StatusCode(403)));
        api.MapGet("/overview", async (int? days, NotificationDatabase db, TimeProvider clock, CancellationToken ct) =>
        {
            if (days is not (null or 1 or 7 or 30)) return Results.BadRequest();
            var now = clock.GetUtcNow();
            var currentFrom = now.AddDays(-(days ?? 1));
            var previousFrom = now.AddDays(-2 * (days ?? 1));
            var notices = Telegram(db, now);
            var active = notices.Where(x => x.State == "pending" || x.State == "queued" || x.State == "sending");
            var snapshot = await active.GroupBy(_ => 1).Select(g => new
            {
                Pending = g.Count(),
                OldestDueAt = g.Where(x => x.DueAt <= now).Min(x => (DateTimeOffset?)x.DueAt)
            }).SingleOrDefaultAsync(ct);
            var telegram = await notices.Where(x => x.CreatedAt >= previousFrom && x.CreatedAt < now)
                .GroupBy(x => new { x.Type, x.State, Previous = x.CreatedAt < currentFrom })
                .Select(g => new { g.Key.Type, g.Key.State, g.Key.Previous, Count = g.Count(), Attempts = g.Sum(x => (long)x.Attempts) })
                .ToArrayAsync(ct);
            var push = await (from delivery in db.PushDeliveries.AsNoTracking()
                              join notice in db.Notices on delivery.NoticeId equals notice.Id
                              where delivery.ClaimedAt >= previousFrom && delivery.ClaimedAt < now
                              select new { delivery.ClaimedAt, notice.Type, State = delivery.Result ?? "claimed" })
                .GroupBy(x => new { x.Type, x.State, Previous = x.ClaimedAt < currentFrom })
                .Select(g => new { g.Key.Type, g.Key.State, g.Key.Previous, Count = g.Count() }).ToArrayAsync(ct);
            var timing = await db.Notices.AsNoTracking().Where(x => x.DeliveredAt >= previousFrom && x.DeliveredAt < now)
                .GroupBy(x => x.DeliveredAt < currentFrom).Select(g => new
                {
                    Previous = g.Key,
                    Count = g.Count(),
                    MeanSeconds = g.Average(x => (x.DeliveredAt!.Value - x.DueAt).TotalSeconds)
                }).ToArrayAsync(ct);

            return Results.Ok(new
            {
                updatedAt = now,
                from = currentFrom,
                previousFrom,
                pending = snapshot?.Pending ?? 0,
                oldestDueAt = snapshot?.OldestDueAt,
                failures = telegram.Where(x => !x.Previous && DeliveryOutcomes.IsFailed(x.State)).Sum(x => x.Count),
                telegram,
                push,
                timing
            });
        });
        api.MapGet("/issues", async (int? days, int? offset, string? state, NotificationDatabase db, TimeProvider clock, CancellationToken ct) =>
        {
            if (days is not (null or 1 or 7 or 30) || offset is < 0 or > int.MaxValue - 50 ||
                state is not null && !DeliveryOutcomes.IsFailed(state)) return Results.BadRequest();
            var now = clock.GetUtcNow();
            var currentFrom = now.AddDays(-(days ?? 1));
            var query = Telegram(db, now).Where(x => x.CreatedAt >= currentFrom && x.CreatedAt < now &&
                (x.State == "rejected" || x.State == "unlinked" || x.State == "expired"));
            if (state is not null) query = query.Where(x => x.State == state);
            var limit = 50;
            var skip = offset ?? 0;
            var rows = await query.OrderByDescending(x => x.CreatedAt).ThenBy(x => x.NoticeId).Skip(skip).Take(limit + 1).ToArrayAsync(ct);
            return Results.Ok(new { items = rows.Take(limit), nextOffset = rows.Length > limit ? skip + limit : (int?)null, updatedAt = now });
        });
    }

    private static IQueryable<DeliveryRow> Telegram(NotificationDatabase db, DateTimeOffset now) =>
        db.Notices.AsNoTracking().Select(x => new DeliveryRow
        {
            NoticeId = x.Id,
            Type = x.Type,
            State = x.ExpiresAt <= now && (x.State == "pending" || x.State == "queued" || x.State == "sending") ? "expired" : x.State,
            CreatedAt = x.CreatedAt,
            DueAt = x.DueAt,
            ExpiresAt = x.ExpiresAt,
            DeliveredAt = x.DeliveredAt,
            Attempts = x.Attempts
        });
}
