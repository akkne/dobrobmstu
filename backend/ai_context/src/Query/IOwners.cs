namespace AiContext.Query;

public interface IOwners
{
    Task<SessionUser> VerifyUserAsync(SessionHeaders session, CancellationToken ct);
    Task<ScheduleGroup> ScheduleGroupAsync(string? requested, SessionUser user, SessionHeaders session, CancellationToken ct);
    Task<IReadOnlyList<CatalogLesson>?> CatalogLessonsAsync(string group, DateTimeOffset from, DateTimeOffset to, bool firstOnly, SessionHeaders session, CancellationToken ct, bool includeOngoing = false);
    Task<System.Text.Json.JsonElement> TimeAdviceAsync(DateTimeOffset from, DateTimeOffset to, IReadOnlyList<CatalogLesson> lessons, SessionHeaders session, CancellationToken ct);
    Task<CurrentFact?> ReadAsync(string source, string kind, string id, SessionHeaders session, CancellationToken ct);
    Task<CurrentFact?> LessonTeacherAsync(string lessonId, long lessonVersion, SessionHeaders session, CancellationToken ct);
    Task VerifyGroupAsync(string group, SessionHeaders session, CancellationToken ct);
    IAsyncEnumerable<ScheduledLesson> ScheduleAsync(string group, DateTimeOffset from, DateTimeOffset to, SessionHeaders session, CancellationToken ct);
}
