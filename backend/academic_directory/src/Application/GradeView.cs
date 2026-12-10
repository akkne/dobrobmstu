namespace AcademicDirectory.Application;

public sealed record GradeView(string GradeId, string StudentProfileId, string OfferingId, string AssessmentId, string Value, string Scale, DateTimeOffset AssessedAt, int Revision, Guid UpdatedBy, string? LessonId, string? AssessmentKind);
