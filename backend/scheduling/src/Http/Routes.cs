using Microsoft.EntityFrameworkCore;
using Scheduling.Application;
using Scheduling.Domain;
using Scheduling.Infrastructure;

namespace Scheduling.Http;

public static class Routes
{
    public static void MapScheduling(this WebApplication app)
    {
        app.MapGet("/health/ready", async (SchedulingDb db, CancellationToken ct) =>
            await db.Gates.AnyAsync(x => x.Id == "commands", ct) ? Results.Ok(new { status = "ready" }) : Results.StatusCode(503));
        var api = app.MapGroup("/api/v1");
        api.MapGet("/groups/{id}/schedule", ReadGroupAsync);
        var catalog = api.MapGroup("/schedule-catalog");
        catalog.MapGet("/teachers", async (IOwners owners, CatalogScheduleReads reads, CancellationToken ct) =>
        {
            await owners.IdentifyAsync(ct);
            return await reads.TeachersAsync(ct);
        });
        catalog.MapGet("/teachers/{id}/schedule", async (string id, HttpRequest http, IOwners owners, CatalogScheduleReads reads, CancellationToken ct) =>
        {
            await owners.IdentifyAsync(ct);
            return await reads.TeacherScheduleAsync(id, Time(http, 92), ct);
        });
        catalog.MapGet("/groups/schedule", async (string group, HttpRequest http, IOwners owners, CatalogScheduleReads reads, CancellationToken ct) =>
        {
            await owners.IdentifyAsync(ct);
            return await reads.GroupScheduleAsync(group, Time(http, 92), ct);
        });
        app.MapGet("/internal/v1/conferences/lessons/{id}", async (string id, ScheduleReads reads, IOwners owners, CancellationToken ct) =>
            await reads.ConferenceLessonAsync(await owners.IdentifyAsync(ct), id, ct));
        app.MapGet("/internal/v1/teaching/lessons", async (HttpRequest http, ScheduleReads reads, IOwners owners, CancellationToken ct) =>
        {
            var actor = await owners.IdentifyAsync(ct);
            var (skip, limit) = Page(http);
            return await reads.TeachingAsync(actor, Time(http, 31), skip, limit, ct);
        });
        app.MapGet("/internal/v1/teaching/lessons/{id}", async (string id, ScheduleReads reads, IOwners owners, CancellationToken ct) =>
            await reads.TeachingLessonAsync(await owners.IdentifyAsync(ct), Ids.Check(id), ct));
        app.MapGet("/internal/v1/telegram/groups/{id}/schedule", ReadGroupAsync);
        app.MapGet("/internal/v1/telegram/schedule-groups/{id}/schedule", async (string id, HttpRequest http, ScheduleReads reads, IOwners owners, CancellationToken ct) =>
        {
            await owners.IdentifyAsync(ct);
            return await reads.WholeGroupScheduleAsync(id, Time(http, 1), ct);
        });
        app.MapGet("/internal/v1/telegram/lessons/{id}/changes/{revision:long}", async (string id, long revision, ScheduleReads reads, IOwners owners, CancellationToken ct) =>
            await reads.IsVisibleChangeAsync(await owners.IdentifyAsync(ct), Ids.Check(id), revision, ct));
        api.MapGet("/rooms", async (HttpRequest http, ScheduleReads reads, IOwners owners, CancellationToken ct) =>
        {
            (await owners.IdentifyAsync(ct)).RequireTeacher(true);
            var (skip, limit) = Page(http);
            var equipment = http.Query["equipment"].SelectMany(x => (x ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries)).ToArray();
            return await reads.RoomsAsync(Time(http, 1), Integer(http, "capacity", 0), equipment, skip, limit, ct);
        });
        var reservations = app.MapGroup("/internal/v1/classroom-reservations");
        reservations.MapPost("/", async (ReservationInput input, HttpContext http, IOwners owners, ICommands store, RequestCommands commands, CancellationToken ct) =>
        {
            var actor = await owners.IdentifyAsync(ct);
            actor.RequireTeacher(true);
            return await RunAsync(http, actor, store, input, () => commands.ReserveAsync(actor, input, ct), ct);
        });
        reservations.MapGet("/rooms/{id}/schedule", async (string id, HttpRequest http, ScheduleReads reads, IOwners owners, CancellationToken ct) =>
        {
            (await owners.IdentifyAsync(ct)).RequireTeacher(true);
            var (skip, limit) = Page(http);
            return await reads.RoomScheduleAsync(Ids.Check(id), Time(http, 1), skip, limit, ct);
        });
        app.MapGet("/internal/v1/gradebook/lessons/{id}", async (string id, ScheduleReads reads, IOwners owners, CancellationToken ct) =>
            await reads.GradebookLessonAsync(await owners.IdentifyAsync(ct), Ids.Check(id), ct));
        api.MapGet("/admin/scheduling/lessons", async (HttpRequest http, ScheduleReads reads, IOwners owners, CancellationToken ct) =>
        {
            var actor = await owners.IdentifyAsync(ct);
            var (skip, limit) = Page(http);
            return await reads.GradebookScheduleAsync(actor, Time(http, 1), skip, limit, ct);
        });
        api.MapGet("/admin/scheduling/requests", async (HttpRequest http, IOwners owners, AdminRequestReads reads, CancellationToken ct) =>
        {
            (await owners.IdentifyAsync(ct)).RequireAdmin();
            var (skip, limit) = Page(http);
            return await reads.ListAsync(http.Query["status"], http.Query["kind"], http.Query["room"], skip, limit, ct);
        });
        api.MapGet("/admin/scheduling/data-overview", async (IOwners owners, SchedulingDb db, TimeProvider clock, CancellationToken ct) =>
        {
            (await owners.IdentifyAsync(ct)).RequireAdmin();
            return await ScheduleDataOverview.ReadAsync(db, clock, ct);
        });
        api.MapGet("/admin/scheduling/overview", async (HttpRequest http, IOwners owners, AdminRequestReads reads, CancellationToken ct) =>
        {
            (await owners.IdentifyAsync(ct)).RequireAdmin();
            return await reads.OverviewAsync(Integer(http, "days", 1), ct);
        });
        api.MapGet("/admin/scheduling/requests/{id:guid}/occupancy", async (Guid id, IOwners owners, AdminRequestReads reads, CancellationToken ct) =>
        {
            var actor = await owners.IdentifyAsync(ct);
            actor.RequireAdmin();
            return await reads.OccupancyAsync(actor, id, ct);
        });
        api.MapPut("/admin/scheduling/rooms/{id}", async (string id, HttpContext http, IOwners owners, ICommands store, Placements placements, CancellationToken ct) =>
        {
            var actor = await owners.IdentifyAsync(ct);
            actor.RequireAdmin();
            return await RunAsync(http, actor, store, new { id }, async () => CommandResult.Ok(await placements.RefreshRoomAsync(id, ct)), ct);
        });
        api.MapPut("/admin/scheduling/lessons/{id}", async (string id, LessonInput input, HttpContext http, IOwners owners, ICommands store, LessonCommands lessons, CancellationToken ct) =>
        {
            var actor = await owners.IdentifyAsync(ct);
            actor.RequireAdmin();
            return await RunAsync(http, actor, store, input, () => lessons.UpsertAsync(id, input, ct), ct);
        });
        api.MapPost("/admin/scheduling/lessons/{id}/cancel", async (string id, RevisionInput input, HttpContext http, IOwners owners, ICommands store, LessonCommands lessons, CancellationToken ct) =>
        {
            var actor = await owners.IdentifyAsync(ct);
            actor.RequireAdmin();
            return await RunAsync(http, actor, store, input, () => lessons.CancelAsync(id, input.Revision, ct), ct);
        });
        api.MapGet("/requests", async (HttpRequest http, IOwners owners, ScheduleReads reads, CancellationToken ct) =>
        {
            var actor = await owners.IdentifyAsync(ct);
            var (skip, limit) = Page(http);
            return await reads.OwnRequestsAsync(actor, skip, limit, ct);
        });
        api.MapPost("/requests", async (CreateRequest input, HttpContext http, IOwners owners, ICommands store, RequestCommands commands, CancellationToken ct) =>
        {
            var actor = await owners.IdentifyAsync(ct);
            actor.RequireTeacher();
            return await RunAsync(http, actor, store, input, () => commands.CreateAsync(actor, input, ct), ct);
        });
        api.MapGet("/requests/{id:guid}", async (Guid id, IOwners owners, ScheduleReads reads, CancellationToken ct) =>
            await reads.RequestAsync(await owners.IdentifyAsync(ct), id, ct));
        api.MapPost("/requests/{id:guid}/decision", async (Guid id, DecisionInput input, HttpContext http, IOwners owners, ICommands store, RequestCommands commands, CancellationToken ct) =>
        {
            var actor = await owners.IdentifyAsync(ct);
            actor.RequireAdmin();
            return await RunAsync(http, actor, store, input, () => commands.DecideAsync(actor, id, input, ct), ct);
        });
        api.MapPost("/requests/{id:guid}/cancel", async (Guid id, RevisionInput input, HttpContext http, IOwners owners, ICommands store, RequestCommands commands, CancellationToken ct) =>
        {
            var actor = await owners.IdentifyAsync(ct);
            return await RunAsync(http, actor, store, input, () => commands.CancelAsync(actor, id, input.Revision, ct), ct);
        });
        app.MapGet("/internal/v1/context/{entityType}/{entityId}", async (string entityType, string entityId, IOwners owners, ScheduleReads reads, CancellationToken ct) =>
            await reads.ContextAsync(await owners.IdentifyAsync(ct), entityType, entityId, ct));
    }

    private static async Task<SchedulePage> ReadGroupAsync(string id, HttpRequest http, ScheduleReads reads, IOwners owners, CancellationToken ct)
    {
        var actor = await owners.IdentifyAsync(ct);
        var (skip, limit) = Page(http);
        var includeCatalog = !http.Path.StartsWithSegments("/internal") && http.Query["includeCatalog"] == "true";
        return await reads.GroupAsync(actor, Ids.Check(id), Time(http, 92), skip, limit, ct, includeCatalog);
    }

    private static Interval Time(HttpRequest request, int days) =>
        Interval.Create(Interval.Parse(request.Query["from"]), Interval.Parse(request.Query["to"]), days);

    private static int Integer(HttpRequest request, string key, int fallback) =>
        !request.Query.ContainsKey(key) ? fallback : int.TryParse(request.Query[key], out var value) ? value : throw Fault.Invalid();

    private static (int Skip, int Limit) Page(HttpRequest request)
    {
        var skip = Integer(request, "cursor", 0);
        var limit = Integer(request, "limit", 50);
        return skip is >= 0 and <= int.MaxValue - 100 && limit is >= 1 and <= 100 ? (skip, limit) : throw Fault.Invalid();
    }

    private static async Task<IResult> RunAsync(HttpContext http, Actor actor, ICommands store, object input, Func<Task<CommandResult>> change, CancellationToken ct)
    {
        var result = await store.RunAsync(actor, http.Request.Headers["Idempotency-Key"].ToString(), $"{http.Request.Method} {http.Request.Path}", input, change, ct);
        if (result.IsError) return Errors.Result(http, result.Json == "room_unavailable" ? Fault.Busy() : Fault.Stale());
        return Results.Content(result.Json, "application/json", statusCode: result.Status);
    }
}
