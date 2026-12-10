namespace LibraryService.Catalog;

public sealed class CatalogOptions
{
    public string? ImportPath { get; set; }
    public int ScanSeconds { get; set; } = 15;
}
