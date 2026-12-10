using System.Globalization;
using SupportService.Application;
using static SupportService.Http.SupportEndpoints;

namespace SupportService.Http;

internal static class WorkEndpoints
{
    internal static void Map(RouteGroupBuilder routes)
    {
        routes.MapGet("/staff/work", (HttpContext http, SsoSession session, WorkService work) =>
            StaffAsync(http, session, async caller => Results.Ok(await work.ListAsync(
                Query(http, "view"), Query(http, "service"), Query(http, "status"), Query(http, "priority"),
                Query(http, "search"), caller.Id, Number(http, "offset") ?? 0, Number(http, "limit") ?? 50,
                Instant(http, "from"), Instant(http, "to"), http.RequestAborted))));
        routes.MapGet("/staff/overview", (HttpContext http, SsoSession session, WorkService work) =>
            StaffAsync(http, session, async _ => Results.Ok(await work.OverviewAsync(Number(http, "days") ?? 1, http.RequestAborted))));
        routes.MapGet("/staff/work/{id:guid}", (Guid id, HttpContext http, SsoSession session, WorkService work) =>
            StaffAsync(http, session, async _ => Results.Ok(await work.ThreadAsync(id, null, Number(http, "before"), http.RequestAborted))));
        routes.MapPost("/staff/work/{id:guid}", (Guid id, HttpContext http, SsoSession session, WorkService work) =>
            StaffAsync(http, session, caller => ChangeAsync(id, caller, true, http, session, work)));
        routes.MapGet("/tickets/{id:guid}/thread", (Guid id, HttpContext http, SsoSession session, WorkService work) =>
            HandleAsync(http, session, async caller => Results.Ok(await work.ThreadAsync(id, caller.Id, Number(http, "before"), http.RequestAborted))));
        routes.MapPost("/tickets/{id:guid}/thread", (Guid id, HttpContext http, SsoSession session, WorkService work) =>
            HandleAsync(http, session, caller => ChangeAsync(id, caller, false, http, session, work)));
    }

    private static Task<IResult> StaffAsync(HttpContext http, SsoSession session, Func<Caller, Task<IResult>> action) =>
        HandleAsync(http, session, caller => caller.Role == "admin"
            ? action(caller) : throw new SupportFailure(403, "forbidden"));

    private static async Task<IResult> ChangeAsync(Guid id, Caller caller, bool staff, HttpContext http,
        SsoSession session, WorkService work)
    {
        var key = CommandId(http);
        var input = await ReadAsync<WorkCommand>(http);
        return Results.Ok(await work.ChangeAsync(id, caller.Id, staff, key, input,
            (assignee, ct) => assignee == caller.Id ? Task.FromResult(true) : session.IsAdminAsync(http, assignee, ct),
            http.RequestAborted));
    }

    private static string? Query(HttpContext http, string name) =>
        !http.Request.Query.TryGetValue(name, out var value) ? null :
            value.Count == 1 ? value[0] : throw new SupportFailure(400, "invalid_input");

    private static int? Number(HttpContext http, string name) =>
        Query(http, name) is not { } value ? null :
            int.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out var number)
                ? number : throw new SupportFailure(400, "invalid_input");

    private static DateTimeOffset? Instant(HttpContext http, string name) =>
        Query(http, name) is not { } value ? null :
            DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var instant)
                ? instant.ToUniversalTime() : throw new SupportFailure(400, "invalid_input");
}
