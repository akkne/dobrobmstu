using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;

namespace PersonalPlanner;

public sealed class TeachingCalendar(PlannerDb db, IOwners owners, LessonHomework delivery)
{
    public async Task<object> ReadAsync(Guid user, Period period, CancellationToken ct)
    {
        RequireTeacher();
        var lessons = await owners.TeachingLessonsAsync(period, ct);
        var names = lessons.Length == 0 ? [] : await owners.GroupNamesAsync(ct);
        var materials = await MaterialsAsync(lessons.Select(x => x.Id).ToArray(), ct);
        return new
        {
            items = lessons.Select(lesson => new
            {
                lesson.Id,
                lesson.Title,
                lesson.StartsAt,
                lesson.EndsAt,
                lesson.Room,
                groups = lesson.GroupIds.Select(id => new { id, name = names.GetValueOrDefault(id, id) }),
                materials = LessonMaterialsView.From(materials.GetValueOrDefault(lesson.Id)),
                conferenceId = ConferenceId(user, lesson.Id)
            })
        };
    }

    public async Task<LessonMaterialsView> SaveAsync(string lessonId, JsonObject input, CancellationToken ct)
    {
        RequireTeacher();
        Input.Identifier(lessonId, "lessonId");
        input.Only("revision", "topic", "description", "homework");
        var topic = Field(input, "topic", 200);
        var description = Field(input, "description", 4000);
        var homework = Field(input, "homework", 4000);
        if (input["revision"] is not JsonValue json || !json.TryGetValue<long>(out var revision) || revision < 0)
            throw PlannerError.Invalid("revision");
        await owners.CheckTeachingLessonAsync(lessonId, ct);
        var row = await db.LessonMaterials.FindAsync([lessonId], ct);
        if (row is not null && (revision == row.Revision || revision == row.Revision - 1) &&
            row.Topic == topic && row.Description == description && row.Homework == homework)
            return LessonMaterialsView.From(row);
        if (revision != (row?.Revision ?? 0)) throw PlannerError.Stale();
        if (row is null)
        {
            row = new LessonMaterials { LessonId = lessonId };
            db.LessonMaterials.Add(row);
        }
        if (row.Homework != homework)
            await delivery.SyncAsync(lessonId, homework, ct);
        row.Topic = topic;
        row.Description = description;
        row.Homework = homework;
        row.Revision++;
        return LessonMaterialsView.From(row);
    }

    public Task<Dictionary<string, LessonMaterials>> MaterialsAsync(string[] lessonIds, CancellationToken ct) =>
        db.LessonMaterials.AsNoTracking().Where(x => lessonIds.Contains(x.LessonId)).ToDictionaryAsync(x => x.LessonId, ct);

    private void RequireTeacher()
    {
        if (owners.Role != "teacher") throw PlannerError.TeacherRequired();
    }

    private static string? Field(JsonObject input, string name, int max)
    {
        if (!input.ContainsKey(name)) throw PlannerError.Invalid(name);
        if (input[name] is null) return null;
        if (input[name] is not JsonValue json || !json.TryGetValue<string>(out var value) || value.Length > max || value.Contains('\0'))
            throw PlannerError.Invalid(name);
        var trimmed = value.Trim();
        return trimmed.Length == 0 ? null : trimmed;
    }

    private static Guid ConferenceId(Guid user, string lessonId)
    {
        // A retry or a second tab addresses the same room in Calling.
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes($"teaching-room/{user:D}/{lessonId}"));
        bytes[6] = (byte)((bytes[6] & 0x0f) | 0x80);
        bytes[8] = (byte)((bytes[8] & 0x3f) | 0x80);
        return new Guid(bytes.AsSpan(0, 16), bigEndian: true);
    }
}
