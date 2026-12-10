using Microsoft.EntityFrameworkCore;
using Notifications.Infrastructure;

namespace Notifications.Http;

internal static class DeliveryRoutes
{
    public static void MapDelivery(this WebApplication app)
    {
        // The random Kafka attempt is a single-use capability. These routes are internal to Compose.
        var api = app.MapGroup("/internal/telegram/{id:guid}/{attempt:guid}");
        api.MapPost("/claim", async (Guid id, Guid attempt, NotificationDatabase db, TimeProvider time, CancellationToken ct) =>
        {
            var now = time.GetUtcNow();
            var job = db.Notices.Where(n => n.Id == id && n.Attempt == attempt && n.State == "queued" && n.ExpiresAt > now);
            if (attempt == Guid.Empty || await job.ExecuteUpdateAsync(s => s.SetProperty(n => n.State, "sending")
                .SetProperty(n => n.Attempts, n => n.Attempts + 1).SetProperty(n => n.NextAttempt, now.AddMinutes(2)), ct) == 0)
                return Results.NoContent();
            return Results.Ok();
        });
    }
}
