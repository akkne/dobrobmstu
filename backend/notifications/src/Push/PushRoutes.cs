using Microsoft.Extensions.Options;
using Notifications.Http;

namespace Notifications.Push;

internal static class PushRoutes
{
    public static void MapPushDevices(this WebApplication app)
    {
        var devices = app.MapGroup("/api/v1/notifications/devices").AddEndpointFilter<SessionFilter>();
        devices.MapPut("/{id:guid}", async (Guid id, PushDeviceInput input, HttpContext http,
            PushDeviceRegistry registry, IOptions<PushOptions> options, CancellationToken ct) =>
        {
            if (id == Guid.Empty || !input.IsValid())
                return Results.BadRequest(new { code = "invalid_push_device" });
            if (!options.Value.Enabled)
                return Results.Json(new { code = "push_disabled" }, statusCode: StatusCodes.Status503ServiceUnavailable);
            var expiresAt = await registry.RegisterAsync(id, (Guid)http.Items["user"]!, input, ct);
            return expiresAt == null
                ? Results.Conflict(new { code = "push_device_conflict" })
                : Results.Ok(new { expiresAt });
        });
        devices.MapDelete("/{id:guid}", async (Guid id, HttpContext http, PushDeviceRegistry registry, CancellationToken ct) =>
        {
            await registry.UnlinkAsync((Guid)http.Items["user"]!, id, ct);
            return Results.NoContent();
        });
        devices.MapDelete("", async (HttpContext http, PushDeviceRegistry registry, CancellationToken ct) =>
        {
            await registry.UnlinkAsync((Guid)http.Items["user"]!, null, ct);
            return Results.NoContent();
        });
    }
}
