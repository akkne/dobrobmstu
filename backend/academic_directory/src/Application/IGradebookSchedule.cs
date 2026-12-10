namespace AcademicDirectory.Application;

public interface IGradebookSchedule
{
    Task<GradebookLesson> ReadAsync(string lessonId, CancellationToken ct);
}
