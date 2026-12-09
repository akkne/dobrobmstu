namespace AcademicDirectory.Domain;

public sealed record Person(string Id, Guid? AccountId, string Name);
