namespace LibraryService.Storage;

internal sealed class OutboxMessage
{
    public long Sequence { get; init; }
    public required Guid EventId { get; init; }
    public required string BookId { get; init; }
    public long Version { get; init; }
    public required string Payload { get; init; }
    public DateTimeOffset OccurredAt { get; init; }
    public DateTimeOffset? PublishedAt { get; set; }
}
