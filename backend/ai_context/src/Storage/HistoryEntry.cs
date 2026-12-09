namespace AiContext.Storage;

public sealed class HistoryEntry
{
    public Guid EventId { get; set; }
    public required string Source { get; set; }
    public required string EntityType { get; set; }
    public required string EntityId { get; set; }
    public long EntityVersion { get; set; }
    public required string Type { get; set; }
    public DateTimeOffset OccurredAt { get; set; }
    public required string Facts { get; set; }
    public required string Topic { get; set; }
    public int Partition { get; set; }
    public long Offset { get; set; }
}
