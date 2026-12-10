namespace AiContext.Query;

public sealed record CatalogLesson(string Id, string Title, DateTimeOffset StartsAt, DateTimeOffset EndsAt, string? Room, string? Teacher);
