namespace Scheduling.Domain;

public sealed class Lesson
{
    public required string Id { get; set; }
    public string? SeriesId { get; set; }
    public DateTimeOffset? RecurrenceAt { get; set; }
    public string? OfferingId { get; set; }
    public string? LessonKind { get; set; }
    public string? DeliveryMode { get; set; }
    public Guid? TeacherAccountId { get; set; }
    public required string Title { get; set; }
    public required string[] GroupIds { get; set; }
    public required string[] SubgroupIds { get; set; }
    public string? RoomId { get; set; }
    public string? Room { get; set; }
    public DateTimeOffset StartsAt { get; set; }
    public DateTimeOffset EndsAt { get; set; }
    public string Status { get; set; } = "scheduled";
    public long Revision { get; set; }
}
