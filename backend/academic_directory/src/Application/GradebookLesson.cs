namespace AcademicDirectory.Application;

public sealed record GradebookLesson(string Id, string Title, DateTimeOffset StartsAt, DateTimeOffset EndsAt,
    string[] GroupIds, string[] SubgroupIds, string? OfferingId, long Revision);
