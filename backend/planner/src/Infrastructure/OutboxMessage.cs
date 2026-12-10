namespace PersonalPlanner;

public sealed class OutboxMessage
{
    public long Sequence { get; set; }
    public Guid EventId { get; set; }
    public Guid EntityId { get; set; }
    public long EntityVersion { get; set; }
    public required string PartitionKey { get; set; }
    public required string Envelope { get; set; }
    public required string Type { get; set; }
    public DateTimeOffset OccurredAt { get; set; }
    public DateTimeOffset? PublishedAt { get; set; }
}
