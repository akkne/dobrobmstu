namespace PersonalPlanner;

public sealed record TeachingLesson(string Id, string Title, DateTimeOffset StartsAt, DateTimeOffset EndsAt, string[] GroupIds, string? Room);
