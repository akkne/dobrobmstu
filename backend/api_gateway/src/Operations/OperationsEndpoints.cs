using ApiGateway.Configuration;
using Microsoft.Extensions.Options;

namespace ApiGateway.Operations;

internal static class OperationsEndpoints
{
    internal static void AddOperations(this WebApplicationBuilder builder)
    {
        builder.Services.AddSingleton(TimeProvider.System);
        builder.Services.AddSingleton<OperationsMetrics>();
        builder.Services.AddSingleton<PortalActivity>();
        builder.Services.AddSingleton<ServiceProbes>();
        builder.Services.AddSingleton<OwnerReports>();
        builder.Services.AddHttpClient<OperationsIdentity>((services, client) =>
        {
            client.BaseAddress = new Uri(services.GetRequiredService<IOptions<SsoDestination>>().Value.Address!);
            client.Timeout = TimeSpan.FromSeconds(5);
            client.MaxResponseContentBufferSize = 16_384;
        }).ConfigurePrimaryHttpMessageHandler(NewHandler).RemoveAllLoggers();
        builder.Services.AddHttpClient("readiness", client => client.Timeout = TimeSpan.FromSeconds(2))
            .ConfigurePrimaryHttpMessageHandler(NewHandler).RemoveAllLoggers();
        builder.Services.AddHttpClient("owner-reports", client =>
        {
            client.Timeout = TimeSpan.FromSeconds(3);
            client.MaxResponseContentBufferSize = 16_384;
        }).ConfigurePrimaryHttpMessageHandler(NewHandler).RemoveAllLoggers();
    }

    internal static void MapOperations(this WebApplication app)
    {
        var admin = app.MapGroup("/api/v1/admin/operations");
        admin.AddEndpointFilter(async (context, next) =>
        {
            var http = context.HttpContext;
            http.Response.Headers.CacheControl = "no-store";
            var result = await http.RequestServices.GetRequiredService<OperationsIdentity>().IdentifyAsync(http);
            if (result.Actor is null) return Results.StatusCode(result.Status);
            return result.Actor.Role == "admin" ? await next(context) : Results.StatusCode(403);
        });
        admin.MapGet("/traffic", (int? days, OperationsMetrics metrics) =>
            days is null or 1 or 7 or 30 ? Results.Ok(metrics.Read(days ?? 1)) : Results.BadRequest());
        admin.MapGet("/health", async (ServiceProbes probes, TimeProvider clock, CancellationToken ct) =>
            Results.Ok(new { items = await probes.ReadAsync(ct), updatedAt = clock.GetUtcNow() }));
        admin.MapGet("/sources/{source}", (string source, OwnerReports reports, CancellationToken ct) => reports.ReadAsync(source, ct));
        admin.MapGet("/activity", (PortalActivity activity) => Results.Ok(activity.Read()));
        app.MapPost("/api/v1/portal-activity", async (ActivityInput input, HttpContext http, OperationsIdentity identity, PortalActivity activity) =>
        {
            http.Response.Headers.CacheControl = "no-store";
            var section = Array.IndexOf(PortalActivity.Sections, input.Section);
            if (section < 0) return Results.BadRequest();
            var actor = await identity.IdentifyAsync(http);
            if (actor.Actor is null) return Results.StatusCode(actor.Status);
            activity.Record(actor.Actor, section);
            return Results.NoContent();
        });
    }

    private static HttpClientHandler NewHandler() => new() { AllowAutoRedirect = false, UseCookies = false };
}
