namespace Scheduling.Domain;

public sealed class CatalogScheduleEntry
{
    public required string Id { get; set; }
    public required string SourceId { get; set; }
    public required string GroupName { get; set; }
    public string? GroupUrlId { get; set; }
    public required string Title { get; set; }
    public required DateTimeOffset StartsAt { get; set; }
    public required DateTimeOffset EndsAt { get; set; }
    public string TimeZoneId { get; set; } = "Europe/Moscow";
    public string? Recurrence { get; set; }
    public string? Location { get; set; }
    public string? Description { get; set; }
    public string[] Teachers { get; set; } = [];
    public string[] TeacherIds { get; set; } = [];
}
