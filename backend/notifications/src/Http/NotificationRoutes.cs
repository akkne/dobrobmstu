using Microsoft.EntityFrameworkCore;
using Notifications.Domain;
using Notifications.Infrastructure;

namespace Notifications.Http;

internal static class NotificationRoutes
{
    public static void MapNotifications(this WebApplication app)
    {
        var api = app.MapGroup("/api/v1/notifications").AddEndpointFilter<SessionFilter>();
        api.MapGet("/preferences", (HttpContext http, Inbox inbox, CancellationToken ct) =>
            inbox.ReadAsync((Guid)http.Items["user"]!, ct));
        api.MapPut("/preferences", async (HttpContext http, Preferences input, Inbox inbox, CancellationToken ct) =>
        {
            if (!input.IsValid()) return Results.BadRequest(new { code = "invalid_preferences" });
            return await inbox.ReplaceAsync((Guid)http.Items["user"]!, input, ct) ?
                Results.Ok(input with { Revision = input.Revision + 1 }) : Results.Conflict(new { code = "concurrent_update" });
        });
        api.MapGet("", async (HttpContext http, int? limit, NotificationDatabase db, TimeProvider time, CancellationToken ct) =>
        {
            if (limit is < 1 or > 100) return Results.BadRequest();
            var user = (Guid)http.Items["user"]!;
            var now = time.GetUtcNow();
            return Results.Ok(await db.Notices.Where(n => n.RecipientId == user && n.Visible && n.DueAt <= now)
                .OrderByDescending(n => n.DueAt).ThenByDescending(n => n.Id).Take(limit ?? 50)
                .Select(n => new { n.Id, n.Type, n.Text, n.DueAt, n.CreatedAt, n.ReadAt, n.Group, n.SourceRef }).ToListAsync(ct));
        });
        api.MapGet("/{id:guid}", async (HttpContext http, Guid id, NotificationDatabase db, TimeProvider time, CancellationToken ct) =>
        {
            var user = (Guid)http.Items["user"]!;
            var now = time.GetUtcNow();
            var notice = await db.Notices.Where(n => n.Id == id && n.RecipientId == user && n.Visible && n.DueAt <= now)
                .Select(n => new { n.Id, n.Type, n.Text, n.DueAt, n.CreatedAt, n.ReadAt, n.Group, n.SourceRef }).SingleOrDefaultAsync(ct);
            return notice == null ? Results.NotFound() : Results.Ok(notice);
        });
        api.MapPut("/{id:guid}/read", async (HttpContext http, Guid id, NotificationDatabase db, TimeProvider time, CancellationToken ct) =>
        {
            var user = (Guid)http.Items["user"]!;
            var now = time.GetUtcNow();
            var count = await db.Notices.Where(n => n.Id == id && n.RecipientId == user && n.Visible && n.DueAt <= now)
                .ExecuteUpdateAsync(s => s.SetProperty(n => n.ReadAt, n => n.ReadAt ?? now), ct);
            return count == 0 ? Results.NotFound() : Results.NoContent();
        });
    }
}
