namespace LibraryService.Storage;

internal sealed class CatalogGate
{
    public const int Writer = 1;
    public const int Publisher = 2;

    public int Id { get; init; }
    public Guid Owner { get; set; }
}
