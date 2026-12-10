namespace AcademicDirectory.Application;

public sealed record LessonGradeInput(long LessonRevision, int Revision, decimal? Points, decimal? MaxPoints);
