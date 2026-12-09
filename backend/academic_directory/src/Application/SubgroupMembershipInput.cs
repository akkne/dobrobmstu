namespace AcademicDirectory.Application;

public sealed record SubgroupMembershipInput(string? Id, string StudentProfileId, string SubgroupId, DateOnly ValidFrom, DateOnly? ValidToExclusive);
