namespace AcademicDirectory.Domain;

public sealed record TeachingAssignment(string Id, string TeacherId, string OfferingId, string? SubgroupId, DateOnly ValidFrom, DateOnly? ValidToExclusive);
