namespace LibraryService.Catalog;

public interface ICatalogReader
{
    Task<BookPage> ListAsync(BookQuery query, CancellationToken ct);
    Task<BookDetails?> FindAsync(string id, CancellationToken ct);
}
