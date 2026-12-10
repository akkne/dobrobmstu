using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;

namespace PersonalPlanner;

public sealed class Reminders(PlannerStore store, Access access, TimeProvider clock)
{
    public async Task<JsonObject> ReadAsync(string kind, Guid targetId, Guid user, CancellationToken ct)
    {
        await access.ReadAsync(kind, targetId, user, ct);
        var reminder = await store.Active(Types.Reminder).SingleOrDefaultAsync(e => e.TargetId == targetId && e.OwnerId == user, ct);
        return reminder is null ? Input.Json(new { enabled = false, revision = 0 }) : store.View(reminder);
    }

    public async Task<JsonObject> SetAsync(string kind, Guid targetId, Guid user, JsonObject input, CancellationToken ct)
    {
        input.Only("revision", "enabled", "at", "offsetMinutes");
        var target = await access.ReadAsync(kind, targetId, user, ct);
        var entry = await store.Active(Types.Reminder).SingleOrDefaultAsync(e => e.TargetId == targetId && e.OwnerId == user, ct);
        if (entry is not null || input.ContainsKey("revision")) input.Revision(entry?.Revision ?? 0);
        var enabled = input.Flag("enabled");
        var fields = Input.Json(new { target = new { kind, id = targetId }, enabled });
        if (enabled)
        {
            var absolute = input["at"] is not null;
            if (absolute == (input["offsetMinutes"] is not null)) throw PlannerError.Invalid("at/offsetMinutes");
            fields["triggerKind"] = absolute ? "absolute" : "relative";
            if (absolute) fields["at"] = input.Instant("at").Stamp();
            else
            {
                if (target.DueAt == null) throw PlannerError.Invalid("due");
                fields["offsetMinutes"] = input.Number("offsetMinutes", 0, 43200);
            }
        }
        var fresh = entry is null;
        entry ??= store.Create(Types.Reminder, user);
        entry.TargetId = targetId;
        entry.DueAt = WorkFields.Trigger(fields, target.DueAt);
        store.Change(entry, fields, fresh ? "ReminderCreated" : "ReminderChanged");
        return store.View(entry);
    }

    public async Task RecalculateAsync(PlannerEntry target, CancellationToken ct)
    {
        var reminders = await store.Active(Types.Reminder).Where(r => r.TargetId == target.Id).ToListAsync(ct);
        foreach (var reminder in reminders)
        {
            var fields = reminder.Fields;
            if ((string?)fields["triggerKind"] != "relative" || !fields.Flag("enabled")) continue;
            reminder.DueAt = WorkFields.Trigger(fields, target.DueAt);
            fields.Remove("firedAt");
            store.Change(reminder, fields, "ReminderChanged");
        }
    }

    public async Task<int> DispatchDueAsync(CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var due = await store.Active(Types.Reminder).Where(e => e.DueAt <= now).OrderBy(e => e.DueAt).Take(100).ToListAsync(ct);
        foreach (var entry in due)
        {
            var fields = entry.Fields;
            var target = await store.GetAsync(fields.Object("target").Text("kind"), entry.TargetId!.Value, ct);
            var done = (string?)target.Fields["status"] == "done";
            if (target.Kind == Types.Assignment)
            {
                var progress = await store.Active(Types.Progress).SingleOrDefaultAsync(p => p.OwnerId == entry.OwnerId && p.TargetId == target.Id, ct);
                done = (string?)progress?.Fields["status"] == "done";
            }
            entry.DueAt = null;
            fields[done ? "skippedAt" : "firedAt"] = now.Stamp();
            store.Change(entry, fields, done ? "ReminderSkipped" : "ReminderDue");
        }
        return due.Count;
    }
}
