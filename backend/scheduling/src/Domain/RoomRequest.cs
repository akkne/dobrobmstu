namespace Scheduling.Domain;

public sealed class RoomRequest
{
    public Guid Id { get; set; }
    public Guid AuthorId { get; set; }
    public required string Kind { get; set; }
    public string? LessonId { get; set; }
    public long? LessonRevision { get; set; }
    public required string RoomId { get; set; }
    public DateTimeOffset? CreatedAt { get; set; }
    public DateTimeOffset StartsAt { get; set; }
    public DateTimeOffset EndsAt { get; set; }
    public string Status { get; set; } = "pending";
    public long Revision { get; set; } = 1;
    public string? Reason { get; set; }
    public Guid? DecidedBy { get; set; }
    public DateTimeOffset? DecidedAt { get; set; }
}
