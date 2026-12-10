using System.Data;
using System.Text.Json;
using System.Text.Json.Serialization;
using AiContext.Events;
using AiContext.Query;
using AiContext.Search;
using AiContext.Storage;
using Microsoft.EntityFrameworkCore;

namespace AiContext.Library;

public sealed class LibraryCatalog(ContextDb db, ElasticIndex index, TimeProvider clock)
{
    public const string Source = "library";
    public const string Kind = "book";
    private const int BatchLimit = 500;
    private static readonly JsonSerializerOptions ImportJson = new(JsonSerializerOptions.Web)
    {
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow
    };

    public async Task<int> ImportAsync(Stream input, CancellationToken ct)
    {
        var records = await JsonSerializer.DeserializeAsync<LibraryRecord[]>(input, ImportJson, ct);
        if (records is not { Length: > 0 and <= BatchLimit }) throw new InvalidDataException("Expected 1–500 library records");
        var normalized = records.Select(x => Validate(x, clock.GetUtcNow())).ToArray();
        if (normalized.Select(x => x.Id).Distinct(StringComparer.Ordinal).Count() != normalized.Length ||
            normalized.Select(x => x.SourceUrl).Distinct(StringComparer.Ordinal).Count() != normalized.Length ||
            normalized.Where(x => x.Isbn != null).GroupBy(x => x.Isbn, StringComparer.Ordinal).Any(x => x.Count() > 1))
            throw new InvalidDataException("Duplicate catalog ID, source URL, or ISBN in batch");

        var imported = 0;
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        foreach (var record in normalized)
        {
            var metadata = JsonSerializer.Serialize(record, JsonSerializerOptions.Web);
            var row = await db.LibraryRecords.FindAsync([record.Id], ct);
            if (row != null && record.Version < row.Version) continue;
            if (row?.Version == record.Version)
            {
                // PostgreSQL jsonb can reorder keys. Compare normalized values.
                var current = Read(row);
                if (JsonSerializer.Serialize(current, JsonSerializerOptions.Web) != metadata)
                    throw new InvalidDataException($"Conflicting metadata for {record.Id} version {record.Version}");
                continue;
            }
            if (row == null)
            {
                row = new() { Id = record.Id, SourceUrl = record.SourceUrl, Metadata = metadata };
                db.LibraryRecords.Add(row);
            }
            row.SourceUrl = record.SourceUrl;
            row.Isbn = record.Isbn;
            row.Version = record.Version;
            row.Withdrawn = record.Withdrawn;
            row.Metadata = metadata;
            await IndexQueue.EnqueueAsync(db, Source, Kind, row.Id, row.Version, clock.GetUtcNow(), ct);
            imported++;
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return imported;
    }

    public async Task<IReadOnlyList<CurrentFact>> SearchAsync(string query, CancellationToken ct)
    {
        var hasRecords = await db.LibraryRecords.AnyAsync(x => !x.Withdrawn, ct);
        if (!hasRecords) return [];
        IReadOnlyList<Candidate> hits;
        try { hits = await index.SearchLibraryAsync(query, ct); }
        catch (Exception ex) when (ex is MissingIndexException or HttpRequestException)
        {
            throw new QueryFailure(503, "search_unavailable");
        }
        // Elasticsearch provides ranking only. Validate version and withdrawal against the owner.
        var ids = hits.Select(x => x.EntityId).ToArray();
        var rows = await db.LibraryRecords.AsNoTracking().Where(x => ids.Contains(x.Id) && !x.Withdrawn)
            .ToDictionaryAsync(x => x.Id, ct);
        var facts = new List<CurrentFact>();
        foreach (var hit in hits)
        {
            if (!rows.TryGetValue(hit.EntityId, out var row) || row.Version != hit.EntityVersion) continue;
            var record = Read(row);
            facts.Add(new(Source, Kind, record.Id, record.Version, JsonSerializer.SerializeToElement(record, JsonSerializerOptions.Web)));
        }
        return facts;
    }

    public static LibraryRecord Read(LibraryEntry row) =>
        JsonSerializer.Deserialize<LibraryRecord>(row.Metadata, JsonSerializerOptions.Web)
        ?? throw new InvalidDataException("Invalid canonical catalog record");

    public static string? NormalizeIsbn(string? input)
    {
        if (input == null) return null;
        var clean = string.Concat(input.Where(c => c is not ('-' or ' '))).ToUpperInvariant();
        return clean.Length == 13 && clean.All(char.IsAsciiDigit) ||
               clean.Length == 10 && clean[..9].All(char.IsAsciiDigit) && (char.IsAsciiDigit(clean[9]) || clean[9] == 'X')
            ? clean : null;
    }

    private static LibraryRecord Validate(LibraryRecord? record, DateTimeOffset now)
    {
        static bool Text(string? value, int max) => !string.IsNullOrWhiteSpace(value) &&
            value.Length <= max && !value.Any(char.IsControl);

        if (record == null || !Streams.Identifier(record.Id) || !Text(record.Title, 350) ||
            record.Authors is not { Length: > 0 and <= 12 } || record.Authors.Any(x => !Text(x, 160)) ||
            record.Subjects is not { Length: <= 16 } || record.Subjects.Any(x => !Text(x, 160)) ||
            record.Year is < 1400 or > 2200 || record.Publisher != null && !Text(record.Publisher, 200) ||
            !Text(record.Provenance, 200) || record.RetrievedAt.Year < 2000 || record.RetrievedAt > now.AddDays(1) ||
            record.Version < 1 || record.AccessType is not ("catalog" or "restricted" or "open") ||
            !Uri.TryCreate(record.SourceUrl, UriKind.Absolute, out var uri) ||
            uri.Scheme != "https" || uri.Host != "library.bmstu.ru" || !uri.IsDefaultPort ||
            uri.UserInfo.Length != 0 || uri.Fragment.Length != 0 || uri.Query.Length != 0 ||
            !uri.AbsolutePath.StartsWith("/Catalog/Details/", StringComparison.Ordinal) || uri.AbsolutePath.Length > 200 ||
            uri.Segments.Length is < 4 or > 5 || !uri.Segments.Skip(3).All(x => Streams.Identifier(x.TrimEnd('/'))))
            throw new InvalidDataException($"Invalid catalog record: {record?.Id}");
        var isbn = NormalizeIsbn(record.Isbn);
        if (record.Isbn != null && isbn == null) throw new InvalidDataException($"Invalid ISBN: {record.Id}");
        return record with { Isbn = isbn, SourceUrl = uri.GetLeftPart(UriPartial.Path).TrimEnd('/'), RetrievedAt = record.RetrievedAt.ToUniversalTime() };
    }
}
