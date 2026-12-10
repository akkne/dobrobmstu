namespace AcademicDirectory.Application;

public sealed record RoleInput(string? Id, string PersonId, string GroupId, string Role, DateOnly ValidFrom, DateOnly? ValidToExclusive);
