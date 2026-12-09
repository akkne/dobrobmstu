namespace AcademicDirectory.Domain;

public sealed record SubgroupMembership(string Id, string StudentProfileId, string SubgroupId, DateOnly ValidFrom, DateOnly? ValidToExclusive);
