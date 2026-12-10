namespace AiContext.Query;

public interface IOwners
{
    Task VerifyUserAsync(SessionHeaders session, CancellationToken ct);
    Task<CurrentFact?> ReadAsync(string source, string kind, string id, SessionHeaders session, CancellationToken ct);
    Task<CurrentFact?> LessonTeacherAsync(string lessonId, long lessonVersion, SessionHeaders session, CancellationToken ct);
    Task VerifyGroupAsync(string group, SessionHeaders session, CancellationToken ct);
    IAsyncEnumerable<ScheduledLesson> ScheduleAsync(string group, DateTimeOffset from, DateTimeOffset to, SessionHeaders session, CancellationToken ct);
}
