namespace PersonalPlanner;

public sealed record WorkloadInterval(string Kind, Period Time, Guid? TaskId = null, string? OfferingId = null);
