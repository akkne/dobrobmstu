namespace AiContext.Library;

public sealed class LibraryEntry
{
    public required string Id { get; set; }
    public required string SourceUrl { get; set; }
    public string? Isbn { get; set; }
    public long Version { get; set; }
    public bool Withdrawn { get; set; }
    public required string Metadata { get; set; }
}
