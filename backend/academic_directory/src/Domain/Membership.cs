namespace AcademicDirectory.Domain;

public sealed record Membership(string Id, string StudentProfileId, string GroupId, DateOnly ValidFrom, DateOnly? ValidToExclusive);
