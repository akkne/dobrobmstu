namespace AcademicDirectory.Application;

public sealed record GradePatch(int Revision, string? Value, string? Scale, string? AssessedAt);
