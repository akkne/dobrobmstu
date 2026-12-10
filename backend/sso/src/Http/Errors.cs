using Sso.Application;
using Sso.Domain;

namespace Sso.Http;

internal sealed class Errors(RequestDelegate next, ILogger<Errors> logger)
{
    public async Task InvokeAsync(HttpContext http)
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
                AccountError { Reason: Failure.InvalidInput } or BadHttpRequestException { StatusCode: StatusCodes.Status400BadRequest } =>
                    (StatusCodes.Status400BadRequest, ErrorCodes.InvalidInput, "Проверьте поля запроса.", "Check the request fields."),
                AccountError { Reason: Failure.StudyGroupNotFound } =>
                    (StatusCodes.Status400BadRequest, ErrorCodes.StudyGroupNotFound, "Группа не найдена. Проверьте её название.", "Study group not found. Check the group name."),
                AccountError { Reason: Failure.StudyGroupCatalogUnavailable } =>
                    (StatusCodes.Status503ServiceUnavailable, ErrorCodes.StudyGroupCatalogUnavailable, "Справочник групп недоступен. Попробуйте позже.", "The study group catalog is unavailable. Try again later."),
                AccountError { Reason: Failure.InvalidToken } => (StatusCodes.Status400BadRequest, ErrorCodes.InvalidToken, "Токен недействителен.", "Invalid or expired token."),
                AccountError { Reason: Failure.InvalidCredentials } => (StatusCodes.Status401Unauthorized, ErrorCodes.InvalidCredentials, "Неверные учётные данные.", "Invalid credentials."),
                AccountError { Reason: Failure.Unauthorized } => (StatusCodes.Status401Unauthorized, ErrorCodes.Unauthorized, "Требуется вход.", "Sign in again."),
                AccountError { Reason: Failure.EmailUnconfirmed } => (StatusCodes.Status403Forbidden, ErrorCodes.EmailUnconfirmed, "Подтвердите адрес почты.", "Verify your email address."),
                AccountError { Reason: Failure.Forbidden } => (StatusCodes.Status403Forbidden, ErrorCodes.Forbidden, "Недостаточно прав.", "Access denied."),
                AccountError { Reason: Failure.DuplicateEmail } => (StatusCodes.Status409Conflict, ErrorCodes.EmailInUse, "Адрес уже занят.", "Email address already in use."),
                AccountError { Reason: Failure.NotFound } => (StatusCodes.Status404NotFound, ErrorCodes.NotFound, "Пользователь не найден.", "User not found."),
                AccountError { Reason: Failure.Conflict } => (StatusCodes.Status409Conflict, ErrorCodes.ConcurrentUpdate, "Повторите запрос.", "Retry the request."),
                BadHttpRequestException bad => (bad.StatusCode, ErrorCodes.InvalidRequest, "Некорректный запрос.", "Invalid request."),
                DatabaseUnavailableException =>
                    (StatusCodes.Status503ServiceUnavailable, ErrorCodes.DatabaseUnavailable, "База данных недоступна.", "Database unavailable."),
                _ => (StatusCodes.Status500InternalServerError, ErrorCodes.InternalError, "Ошибка сервера.", "Server error.")
            };
            if (status >= StatusCodes.Status500InternalServerError)
                logger.LogError("Request {RequestId} failed with {ExceptionType}", http.TraceIdentifier, ex.GetType().Name);
            await WriteAsync(http, status, code, ru, en);
        }
    }

    public static Task WriteAsync(HttpContext http, int status, string code, string ru, string en)
        => Response(http, status, code, ru, en).ExecuteAsync(http);

    internal static IResult Response(HttpContext http, int status, string code, string ru, string en)
    {
        var language = http.Request.GetTypedHeaders().AcceptLanguage?.OrderByDescending(l => l.Quality ?? 1)
            .Select(l => l.Value.Value?.Split('-')[0].ToLowerInvariant()).FirstOrDefault(l => l is "en" or "ru") ?? "ru";
        http.Response.Headers.ContentLanguage = language;
        return Results.Json(new { code, message = language == "en" ? en : ru, requestId = http.TraceIdentifier }, statusCode: status);
    }
}
