using System.Globalization;
using Integrations.Application;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Integrations.Http;

internal static class ApiErrors
{
    internal static async Task HandleAsync(HttpContext context, RequestDelegate next, ILogger logger)
    {
        context.Response.Headers.CacheControl = "no-store";
        context.Response.Headers["Referrer-Policy"] = "no-referrer";
        context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        try
        {
            await next(context);
            if (context.Response.StatusCode >= 400 && !context.Response.HasStarted)
            {
                await WriteAsync(context, FromStatus(context.Response.StatusCode));
            }
        }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        {
            context.Abort();
        }
        catch (Exception exception) when (!context.Response.HasStarted)
        {
            var error = exception switch
            {
                IntegrationException integration => integration.Error,
                BadHttpRequestException badRequest => FromStatus(badRequest.StatusCode),
                DbUpdateConcurrencyException => new IntegrationError(IntegrationErrorCategory.Conflict),
                DbUpdateException
                {
                    InnerException: PostgresException
                    {
                        SqlState: PostgresErrorCodes.UniqueViolation
                    or PostgresErrorCodes.SerializationFailure
                    }
                } => new IntegrationError(IntegrationErrorCategory.Conflict),
                _ => new IntegrationError(IntegrationErrorCategory.Transient)
            };
            if (exception is not (IntegrationException or BadHttpRequestException or DbUpdateConcurrencyException))
            {
                logger.LogWarning("Integration request {RequestId} failed ({ErrorType}).", context.TraceIdentifier, exception.GetType().Name);
            }
            await WriteAsync(context, error);
        }
    }

    private static async Task WriteAsync(HttpContext context, IntegrationError error)
    {
        var (status, code, russian, english) = error.Category switch
        {
            IntegrationErrorCategory.InvalidInput => (400, "invalid_input", "Проверьте поля запроса.", "Check the request fields."),
            IntegrationErrorCategory.InvalidOAuthState => (400, "invalid_oauth_state", "Сессия подключения истекла.", "The connection session has expired."),
            IntegrationErrorCategory.Unauthenticated => (401, "unauthorized", "Требуется вход.", "Sign in again."),
            IntegrationErrorCategory.InvalidProviderCredentials => (401, "invalid_provider_credentials",
                "Проверьте адрес и пароль приложения.", "Check the email and app-specific password."),
            IntegrationErrorCategory.PermissionDenied => (403, "forbidden", "Недостаточно прав.", "Access denied."),
            IntegrationErrorCategory.NotFound => (404, "not_found", "Ресурс не найден.", "Resource not found."),
            IntegrationErrorCategory.IdempotencyConflict => (409, "idempotency_conflict",
                "Ключ уже использован для другого запроса.", "This key was already used for a different request."),
            IntegrationErrorCategory.Conflict => (409, "concurrent_update", "Обновите данные и повторите.", "Refresh and try again."),
            IntegrationErrorCategory.ReauthorizationRequired => (409, "reauthorization_required", "Обновите доступ к календарю.",
                "Reconnect to the calendar."),
            IntegrationErrorCategory.Unsupported => (422, "unsupported", "Операция недоступна для этого календаря.",
                "This operation is unavailable for the calendar."),
            IntegrationErrorCategory.RateLimited => (429, "rate_limited", "Повторите попытку позже.", "Try again later."),
            _ => (503, "provider_unavailable", "Интеграция временно недоступна.", "The integration is temporarily unavailable.")
        };

        context.Response.StatusCode = status;
        if (error.RetryAfter is { } retry)
        {
            context.Response.Headers.RetryAfter = Math.Ceiling(retry.TotalSeconds).ToString(CultureInfo.InvariantCulture);
        }

        var language = context.Request.Headers.AcceptLanguage.ToString();
        await context.Response.WriteAsJsonAsync(new
        {
            code,
            message = language.StartsWith("en", StringComparison.OrdinalIgnoreCase) ? english : russian,
            requestId = context.TraceIdentifier
        }, context.RequestAborted);
    }

    private static IntegrationError FromStatus(int status) => new(status switch
    {
        400 or 405 or 413 or 415 => IntegrationErrorCategory.InvalidInput,
        401 => IntegrationErrorCategory.Unauthenticated,
        403 => IntegrationErrorCategory.PermissionDenied,
        404 => IntegrationErrorCategory.NotFound,
        429 => IntegrationErrorCategory.RateLimited,
        _ => IntegrationErrorCategory.Transient
    });
}
