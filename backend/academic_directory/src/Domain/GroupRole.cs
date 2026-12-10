namespace AcademicDirectory.Domain;

public sealed record GroupRole(string Id, string PersonId, string GroupId, string Role, DateOnly ValidFrom, DateOnly? ValidToExclusive, Guid GrantedBy);
