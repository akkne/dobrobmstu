namespace AcademicDirectory.Domain;

public sealed record Teacher(string Id, string PersonId, string? Department, string? OfficeRoomId, string? PublicContact);
