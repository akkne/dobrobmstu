namespace AcademicDirectory.Application;

public sealed record MembershipInput(string? Id, string StudentProfileId, string GroupId, DateOnly ValidFrom, DateOnly? ValidToExclusive);
