using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Routing.Application;
using Routing.Domain;
using Routing.Infrastructure;

namespace Routing.Http;

internal static class RoutingEndpoints
{
    internal static void MapRoutingService(this WebApplication app)
    {
        app.MapGet("/health/ready", async (RoutingDb database, CancellationToken cancellation) =>
            await database.Database.CanConnectAsync(cancellation) &&
            !(await database.Database.GetPendingMigrationsAsync(cancellation)).Any()
                ? Results.Ok()
                : Results.StatusCode(503));

        var routes = app.MapGroup("/api/v1/routing/campuses");
        routes.AddEndpointFilter(async (invocation, next) =>
        {
            var context = invocation.HttpContext;
            await context.RequestServices.GetRequiredService<SsoSession>().CheckAsync(context);
            context.Response.Headers.CacheControl = "private, no-store";
            return await next(invocation);
        });
        routes.MapGet("", (RoutingQueries queries, CancellationToken token) => queries.CampusesAsync(token));
        routes.MapGet("/{campusId}", (Guid campusId, Guid? revisionId, RoutingQueries queries, CancellationToken token) =>
            queries.CampusAsync(campusId, revisionId, token));
        routes.MapGet("/{campusId}/maps/{mapId}",
            (Guid campusId, Guid mapId, Guid revisionId, RoutingQueries queries, CancellationToken token) =>
                queries.MapAsync(campusId, RequiredRevision(revisionId), mapId, token));
        routes.MapGet("/{campusId}/places", (Guid campusId, Guid revisionId, Guid? buildingId, Guid? floorId,
            string? q, string? cursor, int? limit, RoutingQueries queries, CancellationToken token) =>
                queries.PlacesAsync(campusId, RequiredRevision(revisionId), new(buildingId, floorId, q, cursor, limit ?? 25), token));
        routes.MapPost("/{campusId}/routes", (Guid campusId, RouteRequest body, RoutingQueries queries, CancellationToken token) =>
            queries.RouteAsync(campusId, RequiredRevision(body.RevisionId), body.FromPlaceId, body.ToPlaceId, body.Profile, token));
    }

    internal static async Task HandleFailureAsync(HttpContext context, Func<Task> next)
    {
        try
        {
            await next();
        }
        catch (RoutingFailure error)
        {
            await ErrorAsync(context, error.Status, error.Code, error.Message, error.RevisionId);
        }
        catch (BadHttpRequestException error)
        {
            await ErrorAsync(context, error.StatusCode, "invalid_request", "Check the request format.");
        }
        catch (Exception error) when (!context.RequestAborted.IsCancellationRequested && StorageFailure(error) is not null)
        {
            var log = context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("Routing.Http");
            log.LogWarning("Storage request {RequestId} failed with {SqlState}", context.TraceIdentifier, StorageFailure(error)?.SqlState);
            await ErrorAsync(context, 503, "routing_unavailable", "Routing data is temporarily unavailable.");
        }
    }

    private static DbException? StorageFailure(Exception error)
    {
        for (Exception? cause = error; cause is not null; cause = cause.InnerException)
        {
            if (cause is DbException database)
                return database;
        }
        return null;
    }

    private static Guid RequiredRevision(Guid revisionId) => revisionId != Guid.Empty
        ? revisionId
        : throw RoutingRules.Invalid("Provide a revisionId from the campus overview.");

    private static Task ErrorAsync(HttpContext context, int status, string code, string message, Guid? revisionId = null)
    {
        context.Response.StatusCode = status;
        context.Response.Headers.CacheControl = "no-store";
        return context.Response.WriteAsJsonAsync(new RoutingError(code, message, context.TraceIdentifier, revisionId),
            context.RequestAborted);
    }
}
