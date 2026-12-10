using System.Data;
using System.Text.Json;
using System.Text.Json.Serialization;
using AiContext.Query;
using AiContext.Search;
using AiContext.Storage;
using Microsoft.EntityFrameworkCore;

namespace AiContext.Library;

public sealed class LibraryCatalog(ContextDb db, ElasticIndex index, TimeProvider clock)
{
    public const string Source = LibraryRecordRules.Source;
    public const string Kind = LibraryRecordRules.EntityType;
    private const int BatchLimit = 500;
    private static readonly JsonSerializerOptions ImportJson = new(JsonSerializerOptions.Web)
    {
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow
    };

    public async Task<int> ImportAsync(Stream input, CancellationToken ct)
    {
        var records = await JsonSerializer.DeserializeAsync<LibraryRecord[]>(input, ImportJson, ct);
        if (records is not { Length: > 0 and <= BatchLimit }) throw new InvalidDataException("Expected 1–500 library records");
        var normalized = records.Select(x => LibraryRecordRules.Validate(x, clock.GetUtcNow())).ToArray();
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
            if (await db.History.AnyAsync(x => x.Source == Source && x.EntityType == Kind && x.EntityId == record.Id, ct))
                throw new InvalidDataException($"Catalog record {record.Id} is managed by Library Service");
            await SaveAsync(db, row, record, clock.GetUtcNow(), ct);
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

    public static string? NormalizeIsbn(string? input) => LibraryRecordRules.NormalizeIsbn(input);

    internal static async Task SaveAsync(ContextDb db, LibraryEntry? row, LibraryRecord record, DateTimeOffset now, CancellationToken ct)
    {
        var metadata = JsonSerializer.Serialize(record, JsonSerializerOptions.Web);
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
        await IndexQueue.EnqueueAsync(db, Source, Kind, row.Id, row.Version, now, ct);
    }
}
