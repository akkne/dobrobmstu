namespace PersonalPlanner;

public sealed record HomeworkAudience(string Id, string Title, string? OfferingId, Guid[] AccountIds);
