using Scheduling.Domain;

namespace Scheduling.Application;

public sealed record LessonView(string Id, string Title, DateTimeOffset StartsAt, DateTimeOffset EndsAt, string? Room,
    string? RoomId, string Status, long Revision, string? OfferingId, string? LessonKind, string? DeliveryMode)
{
    public static LessonView From(Lesson lesson) => new(lesson.Id, lesson.Title, lesson.StartsAt, lesson.EndsAt,
        lesson.Room, lesson.RoomId, lesson.Status, lesson.Revision, lesson.OfferingId, lesson.LessonKind, lesson.DeliveryMode);
}
