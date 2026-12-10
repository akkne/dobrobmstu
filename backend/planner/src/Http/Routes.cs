using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;

namespace PersonalPlanner;

public static class Routes
{
    private static Guid User(HttpContext http) => (Guid)http.Items["planner.user"]!;
    private static long Revision(HttpRequest request) =>
        long.TryParse(request.Query["revision"], out var revision) && revision > 0 ? revision : throw PlannerError.Invalid("revision");

    public static void MapPlanner(this WebApplication app)
    {
        app.MapGet("/health/ready", async (PlannerDb db, CancellationToken ct) =>
            await db.Database.CanConnectAsync(ct) ? Results.Ok(new { status = "ready" }) : Results.StatusCode(503));

        var authenticated = app.MapGroup("").AddEndpointFilter(async (context, next) =>
        {
            var http = context.HttpContext;
            var ct = http.RequestAborted;
            var services = http.RequestServices;
            http.Items["planner.user"] = await services.GetRequiredService<IOwners>().UserAsync(ct);
            if (HttpMethods.IsGet(http.Request.Method)) return await next(context);
            return await services.GetRequiredService<IPlannerTransaction>().WriteAsync(() => next(context).AsTask(), ct);
        });
        var planner = authenticated.MapGroup("/api/v1/planner");
        planner.MapGet("/workload", (string? date, HttpContext h, Workload workload, CancellationToken ct) =>
            workload.ReadAsync(User(h), date, ct));
        planner.MapGet("/teaching/calendar", (string from, string to, HttpContext h, TeachingCalendar calendar, CancellationToken ct) =>
            calendar.ReadAsync(User(h), Input.Range(Input.Instant(from, "from"), Input.Instant(to, "to"), 31), ct));
        planner.MapPut("/teaching/lessons/{id}/materials", (string id, JsonObject body, TeachingCalendar calendar, CancellationToken ct) =>
            calendar.SaveAsync(id, body, ct));
        planner.MapGet("/tasks", (HttpContext h, Lists lists, CancellationToken ct) => lists.TasksAsync(User(h), h.Request.Query, ct));
        planner.MapPost("/tasks", async (HttpContext h, JsonObject body, WorkItems work, CancellationToken ct) => Created(await work.SaveTaskAsync(User(h), null, body, ct), "tasks"));
        planner.MapGet("/tasks/{id:guid}", async (Guid id, HttpContext h, PlannerStore store, Access access, CancellationToken ct) =>
            store.View(await access.ReadAsync(Types.Task, id, User(h), ct)));
        planner.MapPatch("/tasks/{id:guid}", (Guid id, HttpContext h, JsonObject body, WorkItems work, CancellationToken ct) => work.SaveTaskAsync(User(h), id, body, ct));

        planner.MapGet("/assignments", (HttpContext h, Lists lists, CancellationToken ct) => lists.AssignmentsAsync(User(h), h.Request.Query, ct));
        planner.MapPost("/assignments", async (HttpContext h, JsonObject body, WorkItems work, CancellationToken ct) => Created(await work.SaveAssignmentAsync(User(h), null, body, ct), "assignments"));
        planner.MapGet("/assignments/{id:guid}", async (Guid id, HttpContext h, WorkItems work, Access access, CancellationToken ct) =>
            await work.AssignmentViewAsync(await access.ReadAsync(Types.Assignment, id, User(h), ct), User(h), ct));
        planner.MapPatch("/assignments/{id:guid}", (Guid id, HttpContext h, JsonObject body, WorkItems work, CancellationToken ct) => work.SaveAssignmentAsync(User(h), id, body, ct));
        planner.MapPut("/assignments/{id:guid}/my-progress", (Guid id, HttpContext h, JsonObject body, WorkItems work, CancellationToken ct) => work.ProgressAsync(id, User(h), body, ct));

        foreach (var (path, type) in new[] { ("tasks", Types.Task), ("assignments", Types.Assignment) })
        {
            planner.MapGet($"/{path}/{{id:guid}}/reminder", (Guid id, HttpContext h, Reminders reminders, CancellationToken ct) => reminders.ReadAsync(type, id, User(h), ct));
            planner.MapPut($"/{path}/{{id:guid}}/reminder", (Guid id, HttpContext h, JsonObject body, Reminders reminders, CancellationToken ct) => reminders.SetAsync(type, id, User(h), body, ct));
        }
        foreach (var (path, type) in new[] { ("events", Types.Event), ("study-blocks", Types.Block) })
            planner.MapGet($"/{path}/{{id:guid}}", async (Guid id, HttpContext h, PlannerStore store, Access access, CancellationToken ct) =>
                store.View(await access.ReadAsync(type, id, User(h), ct)));
        foreach (var (path, type) in new[] { ("tasks", Types.Task), ("events", Types.Event), ("study-blocks", Types.Block) })
            planner.MapDelete($"/{path}/{{id:guid}}", async (Guid id, HttpContext h, WorkItems work, CancellationToken ct) =>
            {
                await work.DeleteAsync(type, id, User(h), Revision(h.Request), ct);
                return Results.NoContent();
            });

        planner.MapPost("/events", async (HttpContext h, JsonObject body, EventCommands commands, CancellationToken ct) =>
            Created(await commands.ManualAsync(User(h), Key(h), body, ct), "events"));
        authenticated.MapGet("/internal/v1/planner/events/replay", (HttpContext h, EventCommands commands, CancellationToken ct) =>
            commands.NaturalReplayAsync(User(h), Key(h), h.Request.Headers["X-Request-Hash"].ToString(), ct));
        authenticated.MapPost("/internal/v1/planner/events", (HttpContext h, JsonObject body, EventCommands commands, CancellationToken ct) =>
            commands.NaturalAsync(User(h), Key(h), body, ct));
        planner.MapPatch("/events/{id:guid}", (Guid id, HttpContext h, JsonObject body, Calendar calendar, CancellationToken ct) => calendar.EventAsync(User(h), id, body, ct));
        planner.MapPost("/study-blocks", async (HttpContext h, JsonObject body, Calendar calendar, CancellationToken ct) => Created(await calendar.BlockAsync(User(h), null, body, ct), "study-blocks"));
        planner.MapPatch("/study-blocks/{id:guid}", (Guid id, HttpContext h, JsonObject body, Calendar calendar, CancellationToken ct) => calendar.BlockAsync(User(h), id, body, ct));

        authenticated.MapPost("/internal/v1/planner/time-advice", (HttpContext http, JsonObject body, Proposals proposals, CancellationToken ct) =>
            proposals.AdviseAsync(User(http), body, ct));
        planner.MapGet("/preferences", (HttpContext h, Preferences prefs, CancellationToken ct) => prefs.ViewAsync(User(h), ct));
        planner.MapPut("/preferences", (HttpContext h, JsonObject body, Preferences prefs, CancellationToken ct) => prefs.SaveAsync(User(h), body, ct));
        planner.MapPost("/proposals", async (HttpContext h, JsonObject body, Proposals proposals, CancellationToken ct) => Created(await proposals.CreateAsync(User(h), body, ct), "proposals"));
        planner.MapGet("/proposals/{id:guid}", (Guid id, HttpContext h, Proposals proposals, CancellationToken ct) => proposals.ReadAsync(id, User(h), ct));
        planner.MapPost("/proposals/{id:guid}/confirm", (Guid id, HttpContext h, JsonObject body, Proposals proposals, CancellationToken ct) =>
            proposals.ConfirmAsync(id, User(h), h.Request.Headers["Idempotency-Key"].ToString(), body, ct));
        authenticated.MapGet("/api/v1/me/calendar", (string from, string to, bool? includeUndated, HttpContext h, Calendar calendar, CancellationToken ct) =>
            calendar.ReadAsync(User(h), Input.Range(Input.Instant(from, "from"), Input.Instant(to, "to"), 31), ct, includeUndated == true));

        var telegram = authenticated.MapGroup("/internal/v1/telegram");
        telegram.MapGet("/groups", async (HttpContext http, IOwners owners, CancellationToken ct) =>
            new { userId = User(http), groups = await owners.GroupsAsync(ct) });
        telegram.MapGet("/groups/{group}/schedule", async (string group, string from, string to, IOwners owners, CancellationToken ct) =>
            new { items = await owners.LessonsAsync(group, Input.Range(Input.Instant(from, "from"), Input.Instant(to, "to"), 31), ct) });

        telegram.MapGet("/lessons/{id}/changes/{revision:long}", (string id, long revision, IOwners owners, CancellationToken ct) =>
            owners.CanReadLessonChangeAsync(id, revision, ct));

        authenticated.MapGet("/internal/v1/context/{entityType}/{entityId:guid}", async (string entityType, Guid entityId, HttpContext h, Access access, CancellationToken ct) =>
        {
            if (entityType is not (Types.Task or Types.Assignment or Types.Progress or Types.Event or Types.Block or Types.Reminder)) throw PlannerError.Hidden();
            var entry = await access.ReadAsync(entityType, entityId, User(h), ct);
            var data = PlannerStore.Facts(entry);
            if (entityType == Types.Assignment) data["title"] = entry.Fields["title"]?.DeepClone();
            return new { entityType, entityId, entityVersion = entry.Revision, data };
        });
    }

    private static string Key(HttpContext http)
    {
        var values = http.Request.Headers["Idempotency-Key"];
        if (values.Count > 1 || values.Count == 1 && string.IsNullOrEmpty(values[0]))
            throw PlannerError.Invalid("Idempotency-Key");
        return values.ToString();
    }

    private static IResult Created(JsonObject record, string path) => Results.Created($"/api/v1/planner/{path}/{record["id"]}", record);
}
