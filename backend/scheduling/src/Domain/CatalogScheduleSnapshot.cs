namespace Scheduling.Domain;

public sealed class CatalogScheduleSnapshot
{
    public required string Id { get; set; }
    public required string Payload { get; set; }
    public DateTimeOffset ImportedAt { get; set; }
}
