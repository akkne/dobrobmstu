using Scheduling.Domain;

namespace Scheduling.Application;

public sealed record GradebookLesson(string Id, string Title, DateTimeOffset StartsAt, DateTimeOffset EndsAt,
    string[] GroupIds, string[] SubgroupIds, string? OfferingId, long Revision)
{
    public static GradebookLesson From(Lesson lesson) =>
        new(lesson.Id, lesson.Title, lesson.StartsAt, lesson.EndsAt, lesson.GroupIds, lesson.SubgroupIds, lesson.OfferingId, lesson.Revision);
}
