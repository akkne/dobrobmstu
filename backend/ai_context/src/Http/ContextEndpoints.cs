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
    }

    private static async Task<IResult> QueryAsync(HttpContext context, QueryService service, IOptions<ContextSettings> settings)
    {
        var request = context.Request;
        context.Response.Headers.CacheControl = "no-store";
        if (!request.Headers.TryGetValue("X-Context-Key", out var supplied) || supplied.Count != 1 ||
            !CryptographicOperations.FixedTimeEquals(SHA256.HashData(Encoding.UTF8.GetBytes(supplied[0] ?? "")),
                SHA256.HashData(Encoding.UTF8.GetBytes(settings.Value.ServiceKey)))) return Error(401, "unauthorized");
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(context.RequestAborted);
        deadline.CancelAfter(TimeSpan.FromSeconds(30));
        try
        {
            var session = SessionHeaders.From(request);
            if (!request.HasJsonContentType()) return Error(400, "invalid_query");
            QueryRequest? body;
            try { body = await request.ReadFromJsonAsync<QueryRequest>(deadline.Token); }
            catch (JsonException) { return Error(400, "invalid_query"); }
            if (body == null) return Error(400, "invalid_query");
            return Results.Ok(await service.ExecuteAsync(body, session, deadline.Token));
        }
        catch (QueryFailure failure) { return Error(failure.Status, failure.Code); }
        catch (OperationCanceledException) when (!context.RequestAborted.IsCancellationRequested) { return Error(503, "read_unavailable"); }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or KeyNotFoundException or DbException or InvalidOperationException)
        {
            return Error(503, "read_unavailable");
        }
    }

    private static IResult Error(int status, string code)
    {
        var (ru, en) = status switch
        {
            400 => ("Проверьте параметры запроса.", "Check the query parameters."),
            401 => ("Требуются ключ сервиса и действующая сессия.", "A service key and an active session are required."),
            404 => ("Объект не найден.", "Object not found."),
            _ => ("Не удалось подтвердить данные источника.", "The source data could not be verified.")
        };
        return Results.Json(new { code, message = new { ru, en } }, statusCode: status);
    }
}
