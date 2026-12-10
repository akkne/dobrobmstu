using System.Text.Json;
using Confluent.Kafka;
using MongoDB.Driver;

namespace Messenger.Http;

internal sealed class RequestErrors(RequestDelegate next, ILogger<RequestErrors> logger)
{
    public async Task InvokeAsync(HttpContext http)
    {
        http.Response.Headers.CacheControl = "no-store";
        try
        {
            await next(http);
        }
        catch (Exception error) when (!http.Response.HasStarted && !http.RequestAborted.IsCancellationRequested)
        {
            var status = error switch
            {
                SessionFailure session => session.StatusCode,
                HttpRequestException or JsonException or OperationCanceledException or TimeoutException
                    or MongoException or KafkaException or StackExchange.Redis.RedisException => 503,
                _ => 500
            };
            if (status >= 500)
                logger.LogError("Request {RequestId} failed with {Category}", http.TraceIdentifier, error.GetType().Name);
            await Response(http, status).ExecuteAsync(http);
        }
    }

    internal static IResult Response(HttpContext http, int status)
    {
        var language = http.Request.GetTypedHeaders().AcceptLanguage?
            .Where(item => item.Quality != 0).OrderByDescending(item => item.Quality ?? 1)
            .Select(item => item.Value.Value?.Split('-')[0].ToLowerInvariant())
            .FirstOrDefault(value => value is "en" or "ru") ?? "ru";
        var (code, ru, en) = status switch
        {
            400 => ("invalid_request", "Проверьте параметры запроса.", "Check the request parameters."),
            401 => ("unauthorized", "Требуется вход.", "Sign in to continue."),
            403 => ("forbidden", "Недостаточно прав.", "Access denied."),
            404 => ("not_found", "Объект не найден.", "Resource not found."),
            503 => ("service_unavailable", "Сервис недоступен.", "Service unavailable."),
            _ => ("internal_error", "Ошибка сервера.", "Server error.")
        };
        http.Response.Headers.ContentLanguage = language;
        return Results.Json(new { code, message = language == "en" ? en : ru, requestId = http.TraceIdentifier }, statusCode: status);
    }
}
