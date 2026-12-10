namespace LibraryService.Storage;

internal sealed class Book
{
    public required string Id { get; init; }
    public required string Title { get; set; }
    public required string[] Authors { get; set; }
    public required string[] Subjects { get; set; }
    public required string[] Isbns { get; set; }
    public int? Year { get; set; }
    public long Version { get; set; }
    public bool Withdrawn { get; set; }
    public required string Record { get; set; }
    public required string Metadata { get; set; }
}
