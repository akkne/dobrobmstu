namespace LibraryService.Storage;

internal sealed class RejectedCard
{
    public required string Key { get; init; }
    public required string File { get; init; }
    public string? CardId { get; init; }
    public required string Reason { get; init; }
    public DateTimeOffset RecordedAt { get; init; }
}
