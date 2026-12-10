namespace AcademicDirectory.Domain;

public sealed record Room(string Id, string Number, string Building, int Capacity, string[] Equipment);
