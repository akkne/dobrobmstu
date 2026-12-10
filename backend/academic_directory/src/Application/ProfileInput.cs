namespace AcademicDirectory.Application;

public sealed record ProfileInput(string Id, Guid? AccountId, string Name, string? PersonId);
