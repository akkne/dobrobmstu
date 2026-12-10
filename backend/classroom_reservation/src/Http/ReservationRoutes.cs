using ClassroomReservation.Application;

namespace ClassroomReservation.Http;

public static class ReservationRoutes
{
    public static void MapClassroomReservation(this WebApplication app)
    {
        app.MapGet("/health/ready", async (IScheduling owner, CancellationToken ct) =>
            await owner.IsReadyAsync(ct) ? Results.Ok(new { status = "ready" }) : Results.StatusCode(503));

        var api = app.MapGroup("/api/v1/classroom-reservations");
        api.MapGet("/availability", async (HttpRequest request, IScheduling owner, CancellationToken ct) =>
            Reply(await owner.FindRoomsAsync(Query(request, ["from", "to", "capacity", "equipment", "cursor", "limit"]), Session(request), ct)));
        api.MapGet("/rooms/{roomId}/schedule", async (string roomId, HttpRequest request, IScheduling owner, CancellationToken ct) =>
        {
            if (roomId.Length is < 1 or > 128 || roomId.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not ('_' or '-')))
                return Invalid(request.HttpContext);
            return Reply(await owner.RoomScheduleAsync(roomId, Query(request, ["from", "to", "cursor", "limit"]), Session(request), ct));
        });
        api.MapPost("/", async (ReservationInput input, HttpRequest request, IScheduling owner, CancellationToken ct) =>
        {
            var key = request.Headers["Idempotency-Key"];
            if (key.Count != 1) return Invalid(request.HttpContext);
            return Reply(await owner.ReserveAsync(input, key.ToString(), Session(request), ct));
        });
    }

    public static async Task HandleBadRequestAsync(HttpContext http, RequestDelegate next)
    {
        http.Response.Headers.CacheControl = "no-store";
        try
        {
            await next(http);
        }
        catch (BadHttpRequestException)
        {
            await Invalid(http).ExecuteAsync(http);
        }
        catch (SchedulingUnavailableException)
        {
            await Error(http, 503, "owner_unavailable", "Расписание временно недоступно.", "Scheduling is temporarily unavailable.")
                .ExecuteAsync(http);
        }
    }

    private static string Query(HttpRequest request, string[] keys) => QueryString.Create(
        keys.Where(request.Query.ContainsKey).SelectMany(key =>
            request.Query[key].Select(value => new KeyValuePair<string, string?>(key, value)))).ToUriComponent();

    private static SessionHeaders Session(HttpRequest request) =>
        new(request.Headers.Authorization.ToString() is { Length: > 0 } auth ? auth : null,
            request.Cookies["__Host-sso"], request.Headers.AcceptLanguage.ToString());

    private static IResult Reply(SchedulingResult result) =>
        Results.Content(result.Json, "application/json", statusCode: result.StatusCode);

    private static IResult Invalid(HttpContext http) =>
        Error(http, 400, "invalid_input", "Проверьте параметры запроса.", "Check the request parameters.");

    private static IResult Error(HttpContext http, int status, string code, string russian, string english)
    {
        var language = http.Request.GetTypedHeaders().AcceptLanguage.OrderByDescending(x => x.Quality ?? 1).FirstOrDefault();
        var message = language?.Value.Value?.StartsWith("en", StringComparison.OrdinalIgnoreCase) == true ? english : russian;
        return Results.Json(new { code, message, requestId = http.TraceIdentifier }, statusCode: status);
    }
}
