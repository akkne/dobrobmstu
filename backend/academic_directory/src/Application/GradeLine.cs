namespace AcademicDirectory.Application;

public sealed record GradeLine(long Row, string StudentProfileId, string OfferingId, string AssessmentId, string Value, string Scale, DateTimeOffset AssessedAt);
