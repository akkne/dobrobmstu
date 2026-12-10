namespace AiContext.Library;

public sealed record LibraryRecord(
    string Id, string Title, string[] Authors, int? Year, string? Isbn, string? Publisher,
    string[] Subjects, string SourceUrl, string AccessType, string Provenance,
    DateTimeOffset RetrievedAt, long Version, bool Withdrawn = false);
