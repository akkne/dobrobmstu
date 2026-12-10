using Microsoft.EntityFrameworkCore;
using Scheduling.Domain;
using Scheduling.Http;
using Scheduling.Infrastructure;

namespace Scheduling.Application;

public sealed class LessonCommands(SchedulingDb db, IOwners owners, Placements placements, EventWriter events)
{
    public async Task<CommandResult> UpsertAsync(string id, LessonInput input, CancellationToken ct)
    {
        Ids.Check(id);
        if (string.IsNullOrWhiteSpace(input.Title) || input.Title.Length > 240 || input.TeacherAccountId == Guid.Empty ||
            (input.SeriesId == null) != (input.RecurrenceAt == null)) throw Fault.Invalid();
        if (input.LessonKind is not (null or "lecture" or "seminar" or "practice") ||
            input.DeliveryMode is not (null or "onsite" or "online")) throw Fault.Invalid();
        var groups = Ids.Set(input.GroupIds, true);
        var subgroups = Ids.Set(input.SubgroupIds, false);
        var time = Interval.Create(Interval.Parse(input.StartsAt), Interval.Parse(input.EndsAt));
        var lesson = await db.Lessons.FindAsync([id], ct);
        if ((lesson?.Revision ?? 0) != input.Revision) throw Fault.Stale();
        var previous = lesson == null ? null : (Lesson)db.Entry(lesson).CurrentValues.ToObject();
        DateTimeOffset? recurrence = input.RecurrenceAt == null ? null : Interval.Parse(input.RecurrenceAt);
        if (input.SeriesId != null)
        {
            Ids.Check(input.SeriesId);
            if (await db.Lessons.AnyAsync(x => x.SeriesId == input.SeriesId && x.RecurrenceAt == recurrence && x.Id != id, ct))
                throw Fault.Stale();
        }
        foreach (var group in groups) await owners.CheckGroupAsync(group, ct);
        var room = input.RoomId == null ? null : await placements.RefreshRoomAsync(input.RoomId, ct);
        if (room != null && await placements.IsOccupiedAsync(room.Id, time, id, ct)) throw Fault.Busy();
        if (lesson == null)
        {
            lesson = new Lesson { Id = id, Title = input.Title.Trim(), GroupIds = groups, SubgroupIds = subgroups };
            db.Lessons.Add(lesson);
        }
        lesson.Title = input.Title.Trim();
        lesson.GroupIds = groups;
        lesson.SubgroupIds = subgroups;
        lesson.TeacherAccountId = input.TeacherAccountId;
        lesson.SeriesId = input.SeriesId;
        lesson.RecurrenceAt = recurrence;
        lesson.OfferingId = input.OfferingId == null ? null : Ids.Check(input.OfferingId);
        lesson.LessonKind = input.LessonKind ?? lesson.LessonKind;
        lesson.DeliveryMode = input.DeliveryMode ?? lesson.DeliveryMode;
        lesson.StartsAt = time.Start;
        lesson.EndsAt = time.End;
        lesson.RoomId = room?.Id;
        lesson.Room = room?.Label;
        lesson.Status = "scheduled";
        if (previous != null && db.Entry(lesson).State == EntityState.Unchanged)
            return CommandResult.Ok(LessonView.From(lesson));
        lesson.Revision++;
        bool moved = previous != null && (previous.RoomId != lesson.RoomId || previous.StartsAt != lesson.StartsAt || previous.EndsAt != lesson.EndsAt);
        events.LessonChanged(previous == null ? "LessonCreated" : moved ? "LessonRescheduled" : "LessonUpdated", lesson, previous);
        return CommandResult.Ok(LessonView.From(lesson), previous == null ? 201 : 200);
    }

    public async Task<CommandResult> CancelAsync(string id, long revision, CancellationToken ct)
    {
        var lesson = await db.Lessons.FindAsync([Ids.Check(id)], ct) ?? throw Fault.Hidden();
        if (lesson.Status != "scheduled" || lesson.Revision != revision) throw Fault.Stale();
        lesson.Status = "cancelled";
        lesson.Revision++;
        events.LessonChanged("LessonCancelled", lesson, null);
        return CommandResult.Ok(LessonView.From(lesson));
    }
}
