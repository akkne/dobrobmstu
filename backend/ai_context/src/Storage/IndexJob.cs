namespace AiContext.Storage;

public sealed class IndexJob
{
    public required string Source { get; set; }
    public required string EntityType { get; set; }
    public required string EntityId { get; set; }
    public long EntityVersion { get; set; }
    public int Attempts { get; set; }
    public DateTimeOffset AvailableAt { get; set; }
    public DateTimeOffset QueuedAt { get; set; }
}
