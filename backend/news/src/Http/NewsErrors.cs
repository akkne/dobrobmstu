using Microsoft.EntityFrameworkCore;
using Microsoft.Net.Http.Headers;
using News.Application;
using News.Domain;
using Npgsql;

namespace News.Http;

internal sealed class NewsErrors(RequestDelegate next, ILogger<NewsErrors> log, NewsMetrics metrics)
{
    public async Task InvokeAsync(HttpContext context)
    {
        context.Response.Headers[HeaderNames.CacheControl] = "no-store";
        context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        try
        {
            await next(context);
        }
        catch (NewsException ex) when (!context.Response.HasStarted)
        {
            var (status, code, ru, en) = ex.Error switch
            {
                NewsError.InvalidInput => (400, "invalid_input", "Некорректный запрос.", "Invalid request."),
                NewsError.NotFound => (404, "not_found", "Публикация не найдена.", "Publication not found."),
                NewsError.ConcurrentUpdate => (409, "concurrent_update", "Публикация была изменена.", "Publication was changed."),
                NewsError.Unauthorized => (401, "unauthorized", "Войдите в систему.", "Sign in."),
                NewsError.Forbidden => (403, "forbidden", "Недостаточно прав.", "Access denied."),
                NewsError.MediaTooLarge => (413, "media_too_large", "Превышен лимит вложений.", "Attachment limit exceeded."),
                NewsError.UnsupportedMedia => (415, "unsupported_media", "Формат файла не поддерживается.", "Unsupported file format."),
                NewsError.MediaUnavailable => (503, "media_unavailable", "Хранилище вложений недоступно.", "Media storage unavailable."),
                NewsError.AttachmentInUse => (409, "attachment_in_use", "Вложение используется в тексте.", "The body still refers to this attachment."),
                NewsError.UploadBusy => (429, "busy", "Загрузка временно недоступна.", "Uploads are busy."),
                _ => (503, "identity_unavailable", "Сервис входа недоступен.", "Sign-in service unavailable.")
            };
            await WriteAsync(context, status, code, ru, en);
        }
        catch (BadHttpRequestException ex) when (!context.Response.HasStarted)
        {
            await WriteAsync(context, ex.StatusCode, "invalid_input", "Некорректный запрос.", "Invalid request.");
        }
        catch (Exception ex) when (!context.Response.HasStarted && ex is (NpgsqlException or DbUpdateException or TimeoutException))
        {
            await WriteAsync(context, 503, "database_unavailable", "Хранилище недоступно.", "Database unavailable.");
        }
    }

    private async Task WriteAsync(HttpContext context, int status, string code, string ru, string en)
    {
        var language = context.Request.GetTypedHeaders().AcceptLanguage
            .Where(item => item.Quality != 0)
            .OrderByDescending(item => item.Quality ?? 1)
            .Select(item => item.Value.Value?.Split('-')[0].ToLowerInvariant())
            .FirstOrDefault(value => value is "en" or "ru") ?? "ru";
        context.Response.StatusCode = status;
        context.Response.Headers.ContentLanguage = language;
        var requestId = context.TraceIdentifier;
        metrics.RecordError(code);
        log.LogWarning("News request {RequestId} failed with {Code}", requestId, code);
        await context.Response.WriteAsJsonAsync(new { code, message = language == "en" ? en : ru, requestId },
            context.RequestAborted);
    }
}
