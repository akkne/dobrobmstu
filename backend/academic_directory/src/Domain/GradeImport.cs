namespace AcademicDirectory.Domain;

public sealed record GradeImport(Guid Id, Guid AccountId, string Key, string Digest, DateTimeOffset CreatedAt, int Created, int Updated, int Unchanged);
