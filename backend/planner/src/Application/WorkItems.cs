using Microsoft.EntityFrameworkCore;
using System.Text.Json.Nodes;

namespace PersonalPlanner;

public sealed class WorkItems(PlannerStore store, Access access, IOwners owners, Reminders reminders, TimeProvider clock)
{
    public async Task<JsonObject> SaveTaskAsync(Guid user, Guid? id, JsonObject input, CancellationToken ct)
    {
        input.Only("title", "description", "offeringId", "lessonId", "due", "priority", "status", "estimatedMinutes", "category", "subjectLabel", "revision");
        var entry = id.HasValue ? await access.ReadAsync(Types.Task, id.Value, user, ct) : store.Create(Types.Task, user);
        if (id.HasValue || input.ContainsKey("revision")) input.Revision(entry.Revision);
        var fields = Input.Merge(id.HasValue ? entry.Fields : Input.Json(new { status = "todo", priority = "normal" }), input);
        WorkFields.Validate(fields);
        WorkFields.ValidateClassification(fields);
        fields.Choice("priority", "low", "normal", "high");
        WorkFields.Completion(fields, clock.GetUtcNow());
        await owners.CheckLinksAsync(input, ct);
        var previousDue = entry.DueAt;
        entry.DueAt = Input.Due(fields);
        entry.Status = fields.Text("status");
        entry.OfferingId = (string?)fields["offeringId"];
        store.Change(entry, fields, id.HasValue ? "PersonalTaskChanged" : "PersonalTaskCreated");
        if (entry.DueAt != previousDue) await reminders.RecalculateAsync(entry, ct);
        return store.View(entry);
    }

    public async Task DeleteAsync(string kind, Guid id, Guid user, long revision, CancellationToken ct)
    {
        var entry = await access.ReadAsync(kind, id, user, ct);
        if (entry.Revision != revision) throw PlannerError.Stale();
        if (kind == Types.Task)
        {
            var attached = await store.Active(Types.Block).Where(e => e.TargetId == id && e.EndsAt > clock.GetUtcNow())
                .Concat(store.Active(Types.Reminder).Where(e => e.TargetId == id)).ToListAsync(ct);
            foreach (var child in attached) Remove(child);
        }
        Remove(entry);
    }

    private void Remove(PlannerEntry entry)
    {
        entry.Removed = true;
        entry.DueAt = null;
        store.Change(entry, new JsonObject(), entry.Kind switch
        {
            Types.Task => "PersonalTaskDeleted",
            Types.Block => "StudyBlockDeleted",
            Types.Event => "PersonalEventDeleted",
            _ => "ReminderDeleted"
        });
    }

    public async Task<JsonObject> SaveAssignmentAsync(Guid user, Guid? id, JsonObject input, CancellationToken ct)
    {
        input.Only("title", "description", "kind", "audience", "offeringId", "lessonId", "due", "category", "subjectLabel", "revision");
        var entry = id.HasValue ? await access.ReadAsync(Types.Assignment, id.Value, user, ct) : store.Create(Types.Assignment, user);
        if (id.HasValue)
        {
            if (entry.OwnerId != user || !await access.AssignmentAsync(entry, true, ct)) throw PlannerError.Forbidden();
            if (input.ContainsKey("audience") && !JsonNode.DeepEquals(input["audience"], entry.Fields["audience"])) throw PlannerError.Invalid("audience");
        }
        if (id.HasValue || input.ContainsKey("revision")) input.Revision(entry.Revision);
        var fields = Input.Merge(entry.Fields, input);
        fields["kind"] ??= "organizational";
        fields.Choice("kind", "organizational", "academic");
        if (fields.Text("kind") == "academic" && owners.Role is not ("teacher" or "admin")) throw PlannerError.Forbidden();
        WorkFields.Validate(fields);
        WorkFields.ValidateClassification(fields);
        var previousDue = entry.DueAt;
        entry.DueAt = Input.Due(fields);
        Access.SetAudience(entry, fields);
        fields["publicationStatus"] = "published";
        fields["publishedAt"] ??= clock.GetUtcNow().Stamp();
        entry.Fields = fields;
        if (!await access.AssignmentAsync(entry, true, ct)) throw PlannerError.Forbidden();
        await owners.CheckLinksAsync(input, ct);
        store.Change(entry, fields, id is null ? "AssignmentPublished" : entry.DueAt != previousDue ? "AssignmentDeadlineChanged" : "AssignmentChanged");
        if (entry.DueAt != previousDue) await reminders.RecalculateAsync(entry, ct);
        return await AssignmentViewAsync(entry, user, ct);
    }

    public static JsonObject DefaultProgress() => Input.Json(new { status = "todo", revision = 0 });
    public async Task<JsonObject> AssignmentViewAsync(PlannerEntry entry, Guid user, CancellationToken ct)
    {
        var progress = await store.Active(Types.Progress).SingleOrDefaultAsync(e => e.TargetId == entry.Id && e.OwnerId == user, ct);
        var view = store.View(entry);
        view["myProgress"] = progress is null ? DefaultProgress() : store.View(progress);
        view["overdue"] = entry.DueAt <= clock.GetUtcNow() && (string?)view["myProgress"]!["status"] != "done";
        return view;
    }

    public async Task<JsonObject> ProgressAsync(Guid assignmentId, Guid user, JsonObject input, CancellationToken ct)
    {
        input.Only("revision", "status", "personalPriority", "estimatedMinutes", "privateNote");
        await access.ReadAsync(Types.Assignment, assignmentId, user, ct);
        var progress = await store.Active(Types.Progress).SingleOrDefaultAsync(e => e.TargetId == assignmentId && e.OwnerId == user, ct);
        if (progress is not null || input.ContainsKey("revision")) input.Revision(progress?.Revision ?? 0);
        progress ??= store.Create(Types.Progress, user);
        progress.TargetId = assignmentId;
        var fields = Input.Merge(progress.Revision == 0 ? Input.Json(new { status = "todo", target = new { kind = Types.Assignment, id = assignmentId } }) : progress.Fields, input);
        WorkFields.Completion(fields, clock.GetUtcNow());
        if (fields["estimatedMinutes"] is not null) fields.Number("estimatedMinutes", 1, 10080);
        if (fields["privateNote"] is not null) fields.Text("privateNote", 8000);
        if (fields["personalPriority"] is not null) fields.Choice("personalPriority", "low", "normal", "high");
        store.Change(progress, fields, "AssignmentProgressChanged");
        return store.View(progress);
    }
}
