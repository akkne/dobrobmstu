using Sso.Application;

namespace Sso.Http;

internal static class ReadinessEndpoint
{
    internal static void MapReadiness(this WebApplication app) =>
        app.MapGet(ApiRoutes.Readiness, async (IReadinessCheck readiness, CancellationToken ct) =>
        {
            await readiness.CheckAsync(ct);
            return Results.Ok(new { status = "ready" });
        });
}
