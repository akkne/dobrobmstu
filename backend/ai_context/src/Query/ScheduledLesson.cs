namespace AiContext.Query;

public sealed record ScheduledLesson(string Id, DateTimeOffset StartsAt, long Revision);
