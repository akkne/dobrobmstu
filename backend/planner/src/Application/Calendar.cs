using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;

namespace PersonalPlanner;

public sealed class Calendar(PlannerStore store, Access access, IOwners owners, TeachingCalendar teaching)
{
    public async Task<CalendarData> LoadAsync(Guid user, Period period, bool partial, CancellationToken ct, bool includeAdjacentDay = false)
    {
        var localFrom = includeAdjacentDay ? period.Start.AddDays(-1) : period.Start;
        var localTo = includeAdjacentDay ? period.End.AddDays(1) : period.End;
        var personal = await store.Active(Types.Event).Concat(store.Active(Types.Block))
            .Where(e => e.OwnerId == user && e.StartsAt < localTo && e.EndsAt > localFrom).ToListAsync(ct);
        var lessons = new Dictionary<string, JsonObject>();
        var assignments = new List<PlannerEntry>();
        var scheduling = "available";
        var directory = "available";
        try
        {
            var groups = await owners.GroupsAsync(ct);
            assignments = await access.AssignmentsAsync(groups, await owners.OfferingsAsync(ct), ct);
            foreach (var group in groups)
            {
                try
                {
                    foreach (var lesson in await owners.LessonsAsync(group, period, ct, includeCatalog: !partial))
                        lessons[lesson.Text("id")] = lesson;
                }
                catch (PlannerError e) when (partial && e.Status is 404 or 503) { scheduling = "unavailable"; }
            }
        }
        catch (PlannerError e) when (partial && e.Status is 404 or 503) { directory = scheduling = "unavailable"; }
        catch (PlannerError e) when (e.Status == 404) { throw PlannerError.Unavailable(); }
        var visible = assignments.Select(a => a.Id).ToHashSet();
        var targetIds = personal.Where(e => e.Kind == Types.Block).Select(e => e.TargetId).ToArray();
        visible.UnionWith(await store.Active(Types.Task).Where(t => t.OwnerId == user && targetIds.Contains(t.Id)).Select(t => t.Id).ToListAsync(ct));
        var blocks = personal.Where(e => e.Kind == Types.Block && visible.Contains(e.TargetId!.Value)).ToList();
        var occupiedBlocks = personal.Where(e => e.Kind == Types.Block).Select(CalendarData.Interval).ToList();
        return new(lessons.Values.ToList(), personal.Where(e => e.Kind == Types.Event).ToList(), blocks, assignments, scheduling, directory, occupiedBlocks);
    }

    public async Task<object> ReadAsync(Guid user, Period period, CancellationToken ct, bool includeUndated = false)
    {
        var data = await LoadAsync(user, period, true, ct);
        var offeringNames = data.DirectoryStatus == "available" ? await owners.OfferingNamesAsync(ct) : null;
        string? Subject(PlannerEntry entry) => (string?)entry.Fields["offeringId"] is { } id
            ? offeringNames?.GetValueOrDefault(id) : null;
        var items = new List<JsonObject>();
        var materials = await teaching.MaterialsAsync(data.Lessons.Select(l => l.Identifier("id")).ToArray(), ct);
        foreach (var lesson in data.Lessons)
        {
            var item = Input.Json(new
            {
                kind = "lesson",
                sourceId = lesson["id"],
                title = lesson["title"],
                startsAt = lesson["startsAt"],
                endsAt = lesson["endsAt"],
                room = lesson["room"],
                actions = Array.Empty<string>()
            });
            if (materials.TryGetValue(lesson.Identifier("id"), out var row))
                item["materials"] = Input.Json(new { row.Topic, row.Description, row.Homework });
            items.Add(item);
        }
        var targetIds = data.Blocks.Select(b => b.TargetId).ToArray();
        var tasksForBlocks = await store.Active(Types.Task).Where(t => t.OwnerId == user && targetIds.Contains(t.Id)).ToListAsync(ct);
        var targets = tasksForBlocks.Concat(data.Assignments).ToDictionary(t => t.Id);
        foreach (var entry in data.Events.Concat(data.Blocks))
        {
            var fields = entry.Fields;
            var task = entry.TargetId.HasValue ? targets.GetValueOrDefault(entry.TargetId.Value) : null;
            var title = task is null ? (string?)fields["title"] : task.Fields.Text("title");
            items.Add(Input.Json(new
            {
                kind = entry.Kind,
                sourceId = entry.Id,
                revision = entry.Revision,
                startsAt = entry.StartsAt,
                endsAt = entry.EndsAt,
                title,
                taskSubject = task is null ? null : Subject(task),
                target = fields["target"],
                interval = fields["interval"],
                actions = new[] { "edit", "delete" }
            }));
        }
        foreach (var block in items.Where(i => i.Text("kind") == Types.Block))
        {
            var slot = new Period(block.Instant("startsAt"), block.Instant("endsAt"));
            block["conflict"] = data.Lessons.Any(l => slot.Intersects(new(l.Instant("startsAt"), l.Instant("endsAt")))) ||
                data.Events.Any(e => e.Fields.Flag("busy") && slot.Intersects(CalendarData.Interval(e)));
        }
        var tasks = await store.Active(Types.Task).Where(e => e.OwnerId == user &&
            (e.DueAt >= period.Start && e.DueAt <= period.End.AddDays(1) ||
                includeUndated && e.DueAt == null && e.Status != "done")).ToListAsync(ct);
        foreach (var entry in tasks.Concat(data.Assignments).Where(e => e.DueAt.HasValue))
        {
            // A date-only deadline is displayed on its local date. Overdue starts at the following midnight.
            var date = entry.Fields.Object("due");
            var instant = date.Text("kind") == "date" ? Input.Local(date.Date("date"), TimeOnly.MinValue, date.Zone()) : entry.DueAt!.Value;
            if (instant < period.Start || instant >= period.End) continue;
            items.Add(Input.Json(new { kind = "deadline", sourceId = entry.Id, targetKind = entry.Kind, due = date, startsAt = instant, endsAt = instant, title = entry.Fields["title"], taskSubject = Subject(entry), actions = new[] { "open" } }));
        }
        var undatedAssignments = data.Assignments.Where(entry => includeUndated && !entry.DueAt.HasValue).ToArray();
        var assignmentIds = undatedAssignments.Select(entry => entry.Id).ToArray();
        var completed = assignmentIds.Length == 0 ? [] : await store.Active(Types.Progress)
            .Where(entry => entry.OwnerId == user && assignmentIds.Contains(entry.TargetId!.Value)).ToListAsync(ct);
        var doneAssignments = completed.Where(entry => entry.Fields.Text("status") == "done").Select(entry => entry.TargetId).ToHashSet();
        var undatedTasks = tasks.Where(entry => !entry.DueAt.HasValue).Concat(undatedAssignments.Where(entry => !doneAssignments.Contains(entry.Id)))
            .Select(entry => new { id = entry.Id, title = entry.Fields.Text("title"), taskSubject = Subject(entry) })
            .OrderBy(task => task.title).ThenBy(task => task.id);
        return new { items = items.OrderBy(i => i.Instant("startsAt")), undatedTasks, sources = new { scheduling = data.SchedulingStatus, directory = data.DirectoryStatus, planner = "available" }, nextCursor = (string?)null };
    }

    public async Task<JsonObject> EventAsync(Guid user, Guid? id, JsonObject input, CancellationToken ct)
    {
        input.Only("revision", "title", "description", "interval", "locationText", "busy");
        var entry = id.HasValue ? await access.ReadAsync(Types.Event, id.Value, user, ct) : store.Create(Types.Event, user);
        if (id.HasValue || input.ContainsKey("revision")) input.Revision(entry.Revision);
        var fields = Input.Merge(id.HasValue ? entry.Fields : Input.Json(new { busy = true }), input);
        WorkFields.Validate(fields);
        fields.Flag("busy");
        if (fields["locationText"] is not null) fields.Text("locationText", 500);
        var period = Input.Interval(fields.Object("interval"));
        if (fields.Flag("busy"))
        {
            var blocks = await store.Active(Types.Block).Where(b => b.OwnerId == user && b.StartsAt < period.End && b.EndsAt > period.Start)
                .Select(b => new Period(b.StartsAt!.Value, b.EndsAt!.Value)).ToListAsync(ct);
            EnsureFree(period, blocks, null);
        }
        entry.StartsAt = period.Start;
        entry.EndsAt = period.End;
        store.Change(entry, fields, "PersonalEventChanged");
        return store.View(entry);
    }

    public async Task<JsonObject> BlockAsync(Guid user, Guid? id, JsonObject input, CancellationToken ct)
    {
        input.Only("revision", "target", "startsAt", "endsAt", "status");
        var entry = id.HasValue ? await access.ReadAsync(Types.Block, id.Value, user, ct) : store.Create(Types.Block, user);
        if (id.HasValue || input.ContainsKey("revision")) input.Revision(entry.Revision);
        var fields = Input.Merge(id.HasValue ? entry.Fields : Input.Json(new { origin = "manual", status = "planned" }), input);
        fields.Choice("status", "planned", "done");
        var target = await access.TargetAsync(fields.Object("target"), user, ct);
        var period = Input.Range(fields.Instant("startsAt"), fields.Instant("endsAt"), 1);
        var calendar = await LoadAsync(user, period, false, ct);
        if (id.HasValue)
            calendar.OccupiedBlocks.Remove(CalendarData.Interval(entry));
        EnsureFree(period, calendar.Busy(), null);
        return SaveBlock(entry, fields, target.Id, period);
    }

    public JsonObject SaveBlock(PlannerEntry entry, JsonObject fields, Guid targetId, Period period)
    {
        entry.TargetId = targetId;
        entry.StartsAt = period.Start;
        entry.EndsAt = period.End;
        store.Change(entry, fields, "StudyBlockChanged");
        return store.View(entry);
    }

    public static void EnsureFree(Period period, List<Period> busy, Guid? itemId)
    {
        foreach (var other in busy)
            if (period.Intersects(other)) throw PlannerError.Conflict(new { itemId, startsAt = other.Start, endsAt = other.End });
    }
}
