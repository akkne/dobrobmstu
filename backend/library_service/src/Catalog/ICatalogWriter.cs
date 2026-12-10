namespace LibraryService.Catalog;

public interface ICatalogWriter
{
    Task<ImportResult> ImportAsync(IncomingBook incoming, CancellationToken ct);
    Task<bool> RevokeAsync(string id, CancellationToken ct);
}
