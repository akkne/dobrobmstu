using System.Text.Json;
using Scheduling.Application;
using Scheduling.Domain;

namespace Scheduling.Infrastructure;

public sealed class EventWriter(SchedulingDb db, TimeProvider clock)
{
    public void LessonChanged(string type, Lesson lesson, Lesson? previous)
    {
        // Old placement is appropriate only within an unchanged audience.
        bool sameAudience = previous != null && previous.GroupIds.SequenceEqual(lesson.GroupIds)
            && previous.SubgroupIds.SequenceEqual(lesson.SubgroupIds) && previous.TeacherAccountId == lesson.TeacherAccountId;
        Enqueue(type, "lesson", lesson.Id, lesson.Revision, new
        {
            lesson.GroupIds,
            lesson.SubgroupIds,
            lesson.StartsAt,
            lesson.EndsAt,
            lesson.RoomId,
            lesson.Status,
            previousStartsAt = sameAudience ? previous!.StartsAt : (DateTimeOffset?)null,
            previousEndsAt = sameAudience ? previous!.EndsAt : (DateTimeOffset?)null,
            previousRoomId = sameAudience ? previous!.RoomId : null
        });
    }

    public void RequestChanged(string type, RoomRequest r) =>
        Enqueue(type, "request", r.Id.ToString(), r.Revision, new { r.AuthorId, r.Kind, r.Status, r.RoomId, r.StartsAt, r.EndsAt, r.LessonId });

    private void Enqueue(string type, string entityType, string entityId, long entityVersion, object data)
    {
        var eventId = Guid.NewGuid();
        var payload = JsonSerializer.Serialize(new { eventId, type, schemaVersion = 1, source = "scheduling", entityType, entityId, entityVersion, occurredAt = clock.GetUtcNow(), data }, CommandResult.Options);
        db.Outbox.Add(new OutboxEvent { EntityType = entityType, EntityId = entityId, EntityVersion = entityVersion, EventId = eventId, Payload = payload });
    }
}
