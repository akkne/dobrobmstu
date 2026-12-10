using System.Data.Common;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using AiContext.Query;
using AiContext.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace AiContext.Http;

public static class ContextEndpoints
{
    public static void MapContext(this WebApplication app)
    {
        app.MapGet("/health/ready", async (ContextDb db, CancellationToken ct) =>
            await db.Database.CanConnectAsync(ct) ? Results.Ok(new { status = "ready" }) : Results.StatusCode(503));
        app.MapPost("/internal/v1/context/query", QueryAsync);
        app.MapGet("/internal/v1/operations/overview", ProjectionOverview.ReadAsync);
    }

    private static async Task<IResult> QueryAsync(HttpContext context, QueryService service, IOptions<ContextSettings> settings)
    {
        var request = context.Request;
        context.Response.Headers.CacheControl = "no-store";
        if (!request.Headers.TryGetValue("X-Context-Key", out var supplied) || supplied.Count != 1 ||
            !CryptographicOperations.FixedTimeEquals(SHA256.HashData(Encoding.UTF8.GetBytes(supplied[0] ?? "")),
                SHA256.HashData(Encoding.UTF8.GetBytes(settings.Value.ServiceKey)))) return Error(context, 401, "unauthorized");
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(context.RequestAborted);
        deadline.CancelAfter(TimeSpan.FromSeconds(30));
        try
        {
            var session = SessionHeaders.From(request);
            if (!request.HasJsonContentType()) return Error(context, 400, "invalid_query");
            QueryRequest? body;
            try { body = await request.ReadFromJsonAsync<QueryRequest>(deadline.Token); }
            catch (JsonException) { return Error(context, 400, "invalid_query"); }
            if (body == null) return Error(context, 400, "invalid_query");
            return Results.Ok(await service.ExecuteAsync(body, session, deadline.Token));
        }
        catch (QueryFailure failure) { return Error(context, failure.Status, failure.Code); }
        catch (OperationCanceledException) when (!context.RequestAborted.IsCancellationRequested) { return Error(context, 503, "read_unavailable"); }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or KeyNotFoundException or DbException or InvalidOperationException)
        {
            return Error(context, 503, "read_unavailable");
        }
    }

    private static IResult Error(HttpContext context, int status, string code)
    {
        var (ru, en) = status switch
        {
            400 => ("Проверьте параметры запроса.", "Check the query parameters."),
            401 => ("Требуются ключ сервиса и действующая сессия.", "A service key and an active session are required."),
            409 when code == "group_required" => ("Выберите учебную группу.", "Select a study group."),
            404 => ("Объект не найден.", "Object not found."),
            _ => ("Не удалось подтвердить данные источника.", "The source data could not be verified.")
        };
        var preferred = context.Request.GetTypedHeaders().AcceptLanguage?.Where(x => x.Quality is null or > 0)
            .OrderByDescending(x => x.Quality ?? 1).Select(x => x.Value.Value?.Split('-')[0].ToLowerInvariant())
            .FirstOrDefault(x => x is "ru" or "en");
        context.Response.Headers.ContentLanguage = preferred ?? "ru";
        return Results.Json(new { code, message = preferred == "en" ? en : ru, requestId = context.TraceIdentifier }, statusCode: status);
    }
}
