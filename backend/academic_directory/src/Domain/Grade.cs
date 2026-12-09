namespace AcademicDirectory.Domain;

public sealed record Grade(string Id, string StudentProfileId, string OfferingId, string AssessmentId, string Value, string Scale, DateTimeOffset AssessedAt, int Revision, Guid UpdatedBy);
