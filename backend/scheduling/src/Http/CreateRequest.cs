namespace Scheduling.Http;

public sealed record CreateRequest(string Kind, string RoomId, string StartsAt, string EndsAt, string? LessonId);
