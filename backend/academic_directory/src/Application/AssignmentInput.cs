namespace AcademicDirectory.Application;

public sealed record AssignmentInput(string? Id, string TeacherId, string OfferingId, string? SubgroupId, DateOnly ValidFrom, DateOnly? ValidToExclusive);
