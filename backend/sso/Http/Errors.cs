using Npgsql;
using Sso.Domain;

namespace Sso.Http;

public static class Errors
{
    public static async Task HandleAsync(HttpContext http, RequestDelegate next)
    {
        http.Response.Headers.CacheControl = "no-store";
        try
        {
            await next(http);
        }
        catch (Exception ex) when (!http.Response.HasStarted && !http.RequestAborted.IsCancellationRequested)
        {
            var (status, code, ru, en) = ex switch
            {
                AccountError { Reason: Failure.InvalidInput } or BadHttpRequestException { StatusCode: 400 } =>
                    (400, "invalid_input", "Проверьте поля запроса.", "Check the request fields."),
                AccountError { Reason: Failure.InvalidToken } => (400, "invalid_token", "Токен недействителен.", "Invalid or expired token."),
                AccountError { Reason: Failure.InvalidCredentials } => (401, "invalid_credentials", "Неверные учётные данные.", "Invalid credentials."),
                AccountError { Reason: Failure.Unauthorized } => (401, "unauthorized", "Требуется вход.", "Sign in again."),
                AccountError { Reason: Failure.EmailUnconfirmed } => (403, "email_unconfirmed", "Подтвердите адрес почты.", "Verify your email address."),
                AccountError { Reason: Failure.Forbidden } => (403, "forbidden", "Недостаточно прав.", "Access denied."),
                AccountError { Reason: Failure.DuplicateEmail } => (409, "email_in_use", "Адрес уже занят.", "Email address already in use."),
                AccountError { Reason: Failure.NotFound } => (404, "not_found", "Пользователь не найден.", "User not found."),
                AccountError { Reason: Failure.Conflict } => (409, "concurrent_update", "Повторите запрос.", "Retry the request."),
                BadHttpRequestException bad => (bad.StatusCode, "invalid_request", "Некорректный запрос.", "Invalid request."),
                _ when ex.GetBaseException() is NpgsqlException or System.Net.Sockets.SocketException or TimeoutException =>
                    (503, "database_unavailable", "База данных недоступна.", "Database unavailable."),
                _ => (500, "internal_error", "Ошибка сервера.", "Server error.")
            };
            if (status >= 500)
                http.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("Sso")
                    .LogError("Request {RequestId} failed with {ExceptionType}", http.TraceIdentifier, ex.GetType().Name);
            await WriteAsync(http, status, code, ru, en);
        }
    }

    public static Task WriteAsync(HttpContext http, int status, string code, string ru, string en)
    {
        var language = http.Request.GetTypedHeaders().AcceptLanguage?.OrderByDescending(l => l.Quality ?? 1)
            .Select(l => l.Value.Value?.Split('-')[0].ToLowerInvariant()).FirstOrDefault(l => l is "en" or "ru");
        http.Response.StatusCode = status;
        http.Response.Headers.ContentLanguage = language ?? "ru";
        return http.Response.WriteAsJsonAsync(new { code, message = language == "en" ? en : ru, requestId = http.TraceIdentifier });
    }
}
