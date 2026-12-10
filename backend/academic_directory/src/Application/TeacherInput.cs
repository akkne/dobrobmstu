namespace AcademicDirectory.Application;

public sealed record TeacherInput(string Id, Guid? AccountId, string Name, string? PersonId, string? Department, string? OfficeRoomId, string? PublicContact);
