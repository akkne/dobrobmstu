using Scheduling.Domain;

namespace Scheduling.Application;

public sealed record RequestView(Guid Id, string Kind, Guid AuthorId, string? LessonId, string RoomId, DateTimeOffset StartsAt, DateTimeOffset EndsAt,
    string Status, long Revision, string? Reason, Guid? DecidedBy, DateTimeOffset? DecidedAt)
{
    public static RequestView From(RoomRequest r) => new(r.Id, r.Kind, r.AuthorId, r.LessonId, r.RoomId, r.StartsAt, r.EndsAt, r.Status, r.Revision, r.Reason, r.DecidedBy, r.DecidedAt);
}
