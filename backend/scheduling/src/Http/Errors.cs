using Microsoft.EntityFrameworkCore;
using Npgsql;
using Scheduling.Domain;

namespace Scheduling.Http;

public static class Errors
{
    public static async Task HandleAsync(HttpContext http, RequestDelegate next)
    {
        try { await next(http); }
        catch (Fault error) { await WriteAsync(http, error); }
        catch (BadHttpRequestException) { await WriteAsync(http, Fault.Invalid()); }
        catch (Exception ex) when (ex is NpgsqlException or DbUpdateException or TimeoutException)
        {
            await WriteAsync(http, Fault.Down());
        }
    }

    public static IResult Result(HttpContext http, Fault fault)
    {
        var languages = http.Request.GetTypedHeaders().AcceptLanguage;
        var first = languages?.OrderByDescending(x => x.Quality ?? 1).FirstOrDefault()?.Value.Value;
        var message = first?.StartsWith("en", StringComparison.OrdinalIgnoreCase) == true ? fault.Message : fault.Russian;
        return Results.Json(new { code = fault.Code, message, requestId = http.TraceIdentifier }, statusCode: fault.Status);
    }

    private static Task WriteAsync(HttpContext http, Fault fault) => Result(http, fault).ExecuteAsync(http);
}
