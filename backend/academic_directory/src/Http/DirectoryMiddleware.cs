namespace AcademicDirectory.Http;

public sealed class DirectoryMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext http, SsoClient sso)
    {
        try
        {
            if (http.Request.Path.StartsWithSegments("/api") || http.Request.Path.StartsWithSegments("/internal"))
            {
                http.Response.Headers.CacheControl = "no-store";
                var actor = await sso.IdentifyAsync(http.Request, http.RequestAborted);
                if (http.Request.Path.StartsWithSegments("/api/v1/admin") && !actor.IsAdmin)
                    throw new DirectoryError(403, "forbidden");
                http.Items[typeof(Actor)] = actor;
            }
            await next(http);
        }
        catch (DirectoryError e) { await WriteErrorAsync(http, e); }
        catch (BadHttpRequestException e) { await WriteErrorAsync(http, new(e.StatusCode, "invalid_input", "request")); }
        catch (InvalidDataException) { await WriteErrorAsync(http, DirectoryError.Invalid("file")); }
        catch (Exception ex) when (DatabaseFailures.IsUnavailable(ex))
        {
            await WriteErrorAsync(http, DirectoryError.Unavailable());
        }
    }

    private static Task WriteErrorAsync(HttpContext http, DirectoryError e)
    {
        var english = http.Request.GetTypedHeaders().AcceptLanguage?.OrderByDescending(x => x.Quality ?? 1)
            .FirstOrDefault()?.Value.Value?.StartsWith("en", StringComparison.OrdinalIgnoreCase) == true;
        var (ru, en) = e.Code switch
        {
            "invalid_session" => ("Требуется действующая сессия.", "A valid session is required."),
            "forbidden" => ("Недостаточно прав.", "You do not have permission."),
            "not_found" => ("Запись не найдена.", "Record not found."),
            "lesson_offering_missing" => ("Занятие не связано с курсом.", "This class is not linked to a course."),
            "conflict" => ("Конфликт данных или версии.", "Conflicting data or revision."),
            "owner_unavailable" => ("Источник данных недоступен.", "Data owner unavailable."),
            _ => ("Некорректные данные запроса.", "Invalid request data.")
        };
        http.Response.StatusCode = e.Status;
        http.Response.Headers.ContentLanguage = english ? "en" : "ru";
        return http.Response.WriteAsJsonAsync(new { code = e.Code, message = english ? en : ru, e.Field, e.Row }, http.RequestAborted);
    }
}
