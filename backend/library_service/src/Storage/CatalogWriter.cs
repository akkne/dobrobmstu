using System.Text.Json;
using AiContext.Library;
using LibraryService.Catalog;
using LibraryService.Events;
using Microsoft.EntityFrameworkCore;

namespace LibraryService.Storage;

internal sealed class CatalogWriter(LibraryDb db, TimeProvider clock, DemoBaseline baseline) : ICatalogWriter
{
    public async Task<ImportResult> ImportAsync(IncomingBook incoming, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.LockAsync(CatalogGate.Writer, ct);
        var row = await db.Books.FindAsync([incoming.Record.Id], ct);
        if (row != null && (row.Withdrawn || SameMetadata(row.Metadata, incoming.Metadata)))
            return ImportResult.Unchanged;

        var demo = row == null ? baseline.Find(incoming.Record.Id) : null;
        var isbns = incoming.Isbns;
        if (baseline.Conflicts(incoming.Record.Id, isbns) ||
            isbns.Length != 0 && await db.Books.AnyAsync(x => x.Id != incoming.Record.Id &&
                x.Isbns.Any(isbn => isbns.Contains(isbn)), ct))
            return ImportResult.DuplicateIsbn;

        var now = clock.GetUtcNow();
        if (demo != null) Enqueue(LibraryRecordRules.Validate(demo, now), LibraryRecordRules.Created, now);
        var version = (row?.Version ?? demo?.Version ?? 0) + 1;
        var record = incoming.Record with { Version = version, RetrievedAt = now };
        if (row == null)
        {
            row = new() { Id = record.Id, Title = record.Title, Authors = [], Subjects = [], Isbns = [], Record = "", Metadata = "" };
            db.Books.Add(row);
        }
        row.Title = record.Title;
        row.Authors = incoming.Authors;
        row.Subjects = incoming.Subjects;
        row.Isbns = isbns;
        row.Year = record.Year;
        row.Version = version;
        row.Record = JsonSerializer.Serialize(record, LibraryRecordRules.Json);
        row.Metadata = incoming.Metadata;
        Enqueue(record, version == 1 ? LibraryRecordRules.Created : LibraryRecordRules.Updated, now);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return ImportResult.Imported;
    }

    public async Task<bool> RevokeAsync(string id, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.LockAsync(CatalogGate.Writer, ct);
        var row = await db.Books.FindAsync([id], ct);
        if (row == null) return false;
        if (row.Withdrawn) return true;
        var record = JsonSerializer.Deserialize<LibraryRecord>(row.Record, LibraryRecordRules.Json)!
            with
        { Version = row.Version + 1, Withdrawn = true };
        row.Version = record.Version;
        row.Withdrawn = true;
        row.Record = JsonSerializer.Serialize(record, LibraryRecordRules.Json);
        Enqueue(record, LibraryRecordRules.Revoked, clock.GetUtcNow());
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return true;
    }

    private void Enqueue(LibraryRecord record, string type, DateTimeOffset now)
    {
        var item = new BookEvent(Guid.NewGuid(), LibraryRecordRules.Source, LibraryRecordRules.EntityType,
            record.Id, record.Version, type, now, 1, record);
        db.Outbox.Add(new()
        {
            EventId = item.EventId,
            BookId = record.Id,
            Version = record.Version,
            OccurredAt = now,
            Payload = JsonSerializer.Serialize(item, LibraryRecordRules.Json)
        });
    }

    private static bool SameMetadata(string left, string right)
    {
        using var stored = JsonDocument.Parse(left);
        using var incoming = JsonDocument.Parse(right);
        return JsonElement.DeepEquals(stored.RootElement, incoming.RootElement);
    }
}
