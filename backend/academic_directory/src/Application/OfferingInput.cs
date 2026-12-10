namespace AcademicDirectory.Application;

public sealed record OfferingInput(string Id, string Name, string TermId, string[] GroupIds, string[]? StudentProfileIds);
