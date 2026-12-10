namespace AiContext.Application;

internal sealed record Lesson(string Id, string GroupId, string Title, DateTimeOffset StartsAt, DateTimeOffset EndsAt,
    string? Room, string? TeacherId);
internal sealed record Teacher(string Id, string DisplayName);
internal sealed record Facts(IReadOnlyList<Lesson> Lessons, IReadOnlyList<Teacher> Teachers);
internal sealed record Source(string Kind, string Id);
internal sealed record Completeness(DateTimeOffset CoverageEnd);
internal sealed record Result(Facts Facts, IReadOnlyList<Source> Sources, Completeness Completeness);
internal sealed record AccessRequest(string? GroupId);
internal sealed record QueryRequest(string? GroupId, string? Intent, DateOnly? Day);

internal enum Intent { NextLesson, NextLessonTeacher, ScheduleOnDate }

internal sealed class ContextError(string code, int status = 503) : Exception(code)
{
    internal string Code => Message;
    internal int Status => status;
}
