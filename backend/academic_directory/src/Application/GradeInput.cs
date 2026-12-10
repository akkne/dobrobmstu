namespace AcademicDirectory.Application;

public sealed record GradeInput(string StudentProfileId, string OfferingId, string AssessmentId, string Value, string Scale, string AssessedAt);
