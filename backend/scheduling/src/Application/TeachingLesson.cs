using Scheduling.Domain;

namespace Scheduling.Application;

public sealed record TeachingLesson(string Id, string Title, DateTimeOffset StartsAt, DateTimeOffset EndsAt, string[] GroupIds, string? Room)
{
    public static TeachingLesson From(Lesson lesson) =>
        new(lesson.Id, lesson.Title, lesson.StartsAt, lesson.EndsAt, lesson.GroupIds, lesson.Room);
}
