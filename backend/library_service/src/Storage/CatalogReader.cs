using System.Text.Json;
using AiContext.Library;
using LibraryService.Catalog;
using Microsoft.EntityFrameworkCore;

namespace LibraryService.Storage;

internal sealed class CatalogReader(LibraryDb db) : ICatalogReader
{
    private const string UnicodeCollation = "und-x-icu";

    public async Task<BookPage> ListAsync(BookQuery query, CancellationToken ct)
    {
        var books = db.Books.AsNoTracking().Where(x => !x.Withdrawn);
        if (query.Search is { Length: > 0 } search)
        {
            var pattern = Pattern(search);
            books = books.Where(x => EF.Functions.ILike(EF.Functions.Collate(x.Title, UnicodeCollation), pattern) ||
                x.Authors.Any(author => EF.Functions.ILike(EF.Functions.Collate(author, UnicodeCollation), pattern)));
        }
        if (query.Year is int year) books = books.Where(x => x.Year == year);
        if (query.Subject is { Length: > 0 } subject)
        {
            var pattern = Pattern(subject);
            books = books.Where(x => x.Subjects.Any(value => EF.Functions.ILike(EF.Functions.Collate(value, UnicodeCollation), pattern)));
        }

        var records = await books.OrderBy(x => x.Id).Skip((query.Page - 1) * query.PageSize)
            .Take(query.PageSize + 1).Select(x => x.Record).ToListAsync(ct);
        return new(query.Page, query.PageSize, records.Count > query.PageSize,
            records.Take(query.PageSize).Select(Read).ToArray());
    }

    public async Task<BookDetails?> FindAsync(string id, CancellationToken ct)
    {
        var row = await db.Books.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id && !x.Withdrawn, ct);
        return row == null ? null : new(Read(row.Record), JsonSerializer.Deserialize<JsonElement>(row.Metadata));
    }

    private static LibraryRecord Read(string json) => JsonSerializer.Deserialize<LibraryRecord>(json, LibraryRecordRules.Json)!;

    private static string Pattern(string value) =>
        "%" + value.Replace(@"\", @"\\", StringComparison.Ordinal).Replace("%", @"\%", StringComparison.Ordinal)
            .Replace("_", @"\_", StringComparison.Ordinal) + "%";
}
