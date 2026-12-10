namespace PersonalPlanner;

public sealed record WorkloadTask(Guid Id, string Category, string Priority, bool Done, int? EstimatedMinutes,
    int? RemainingMinutes, DateOnly? DueDay, DateTimeOffset? DueAt, string? OfferingId);
