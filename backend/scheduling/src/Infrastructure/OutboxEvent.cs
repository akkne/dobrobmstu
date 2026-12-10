namespace Scheduling.Infrastructure;

public sealed class OutboxEvent
{
    public long Sequence { get; set; }
    public Guid EventId { get; set; }
    public required string EntityType { get; set; }
    public required string EntityId { get; set; }
    public long EntityVersion { get; set; }
    public required string Payload { get; set; }
    public DateTimeOffset? PublishedAt { get; set; }
}
