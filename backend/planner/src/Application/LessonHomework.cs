using Microsoft.EntityFrameworkCore;
using System.Text.Json.Nodes;

namespace PersonalPlanner;

public sealed class LessonHomework(PlannerStore store, WorkItems work, IOwners owners)
{
    public async Task SyncAsync(string lessonId, string? homework, CancellationToken ct)
    {
        var marker = Input.Json(new { homeworkLessonId = lessonId }).ToJsonString();
        var copies = await store.Active(Types.Task).Where(e => EF.Functions.JsonContains(e.Payload, marker))
            .ToDictionaryAsync(e => e.OwnerId, ct);
        if (homework is not null)
        {
            var audience = await owners.HomeworkAudienceAsync(lessonId, ct);
            var title = homework.Split('\n', 2)[0].Trim();
            if (title.Length > 200) title = title[..(char.IsHighSurrogate(title[198]) ? 198 : 199)] + "…";
            foreach (var account in audience.AccountIds.Distinct())
            {
                var existing = copies.Remove(account, out var entry);
                entry ??= store.Create(Types.Task, account);
                var fields = existing ? entry.Fields : Input.Json(new { status = "todo", priority = "normal" });
                fields["title"] = title;
                fields["description"] = homework;
                fields["category"] = "homework";
                fields["lessonId"] = lessonId;
                fields["homeworkLessonId"] = lessonId;
                fields["subjectLabel"] = audience.Title;
                fields["offeringId"] = audience.OfferingId;
                entry.Status = fields.Text("status");
                entry.OfferingId = audience.OfferingId;
                store.Change(entry, fields, existing ? "PersonalTaskChanged" : "PersonalTaskCreated");
            }
        }
        foreach (var entry in copies.Values)
            await work.DeleteAsync(Types.Task, entry.Id, entry.OwnerId, entry.Revision, ct);
    }
}
