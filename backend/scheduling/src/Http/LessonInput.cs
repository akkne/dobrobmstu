namespace Scheduling.Http;

public sealed record LessonInput(string Title, string[] GroupIds, string[]? SubgroupIds, string StartsAt,
    string EndsAt, string? RoomId, long Revision, Guid? TeacherAccountId, string? OfferingId,
    string? SeriesId, string? RecurrenceAt, string? LessonKind, string? DeliveryMode);
