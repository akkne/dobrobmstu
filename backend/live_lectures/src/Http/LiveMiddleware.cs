using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace LiveLectures;

public sealed class LiveMiddleware(RequestDelegate next, ILogger<LiveMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context, LiveIdentity identity, LectureLifecycle lifecycle, ChatControlSettings chat, RoomRateLimit limits)
    {
        var internalAccess = context.Request.Path.StartsWithSegments(ChatAccessEndpoints.Prefix);
        if (!internalAccess && !context.Request.Path.StartsWithSegments(RoomEndpoints.Prefix))
        {
            await next(context);
            return;
        }
        context.Response.Headers.CacheControl = "no-store";
        try
        {
            if (internalAccess && !chat.Accepts(context.Request.Headers[ChatControlSettings.Header].ToString()))
                throw new LiveException(403, "forbidden");
            if (!lifecycle.Ready) throw new LiveException(503, "database_unavailable");
            var user = await identity.ReadAsync(context.Request, context.RequestAborted);
            context.Features.Set(user);
            if (!internalAccess)
            {
                limits.Check(user.Id, context.Response);
                ValidateIdentifiers(context.Request.Path);
            }
            await next(context);
            if (context.Response.StatusCode == 404 && !context.Response.HasStarted && context.GetEndpoint() is null)
                await ErrorAsync(context, 404, "not_found");
        }
        catch (LiveException ex)
        {
            if (ex.StatusCode >= 500) logger.LogWarning("Request {RequestId} failed with {Code}", context.TraceIdentifier, ex.Code);
            await ErrorAsync(context, ex.StatusCode, ex.Code);
        }
        catch (BadHttpRequestException ex) { await ErrorAsync(context, ex.StatusCode, ex.StatusCode == 413 ? "payload_too_large" : "invalid_input"); }
        catch (Exception ex) when (ex is DbUpdateException or NpgsqlException)
        {
            logger.LogWarning("Request {RequestId} failed with database_unavailable", context.TraceIdentifier);
            await ErrorAsync(context, 503, "database_unavailable");
        }
        catch (Exception ex) when (!context.Response.HasStarted && !context.RequestAborted.IsCancellationRequested)
        {
            logger.LogError("Request {RequestId} failed with {Failure}", context.TraceIdentifier, ex.GetType().Name);
            await ErrorAsync(context, 500, "internal_error");
        }
    }

    private static void ValidateIdentifiers(PathString path)
    {
        path.StartsWithSegments(RoomEndpoints.Prefix, out var remaining);
        var parts = remaining.ToString().Split('/', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length > 0) Validate(parts[0]);
        if (parts.Length > 2 && parts[1] is "admissions" or "connections" or "participants" or "removals") Validate(parts[2]);
        if (parts.Length > 3 && parts[1] == "chat" && parts[2] == "messages") Validate(parts[3]);

        static void Validate(string value)
        {
            if (!Guid.TryParseExact(value, "D", out var id) || id == Guid.Empty) throw new LiveException(400, "invalid_input");
        }
    }

    private static Task ErrorAsync(HttpContext ctx, int status, string code)
    {
        ctx.Response.StatusCode = status;
        if (code == "publisher_unavailable") ctx.Response.Headers.RetryAfter = "2";
        var language = ctx.Request.GetTypedHeaders().AcceptLanguage?.Where(l => l.Quality != 0)
            .OrderByDescending(l => l.Quality ?? 1).Select(l => l.Value.Value?.Split('-')[0].ToLowerInvariant())
            .FirstOrDefault(l => l is "en" or "ru") ?? "ru";
        ctx.Response.Headers.ContentLanguage = language;
        var message = LiveMessages.Get(code, language == "en");
        return ctx.Response.WriteAsJsonAsync(new { code, message, requestId = ctx.TraceIdentifier }, ctx.RequestAborted);
    }
}
