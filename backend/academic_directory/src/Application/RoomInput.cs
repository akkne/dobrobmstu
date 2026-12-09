namespace AcademicDirectory.Application;

public sealed record RoomInput(string Id, string Number, string Building, int Capacity, string[]? Equipment = null);
