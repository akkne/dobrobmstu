using System.Text.Json;
using AiContext.Events;
using AiContext.Storage;
using Microsoft.EntityFrameworkCore;

namespace AiContext.Library;

internal static class LibraryEvents
{
    internal static string? Read(JsonElement data, string kind, string id, long version, string type,
        DateTimeOffset now, out string facts)
    {
        facts = "{}";
        if (kind != LibraryRecordRules.EntityType || !LibraryRecordRules.BmstuId(id))
            return "library_identity";

        if (type is not (LibraryRecordRules.Created or LibraryRecordRules.Updated or LibraryRecordRules.Revoked) ||
            (type == LibraryRecordRules.Created) != (version == 1))
            return "library_type";

        LibraryRecord record;
        try
        {
            record = LibraryRecordRules.Validate(data.Deserialize<LibraryRecord>(LibraryRecordRules.Json), now);
        }
        catch (InvalidDataException) { return "library_record"; }
        catch (JsonException) { return "library_record"; }

        if (record.Id != id || record.Version != version || record.SourceUrl != LibraryRecordRules.SourceUrl(id))
            return "library_identity";
        if (record.Withdrawn != (type == LibraryRecordRules.Revoked))
            return "library_withdrawn";
        facts = JsonSerializer.Serialize(record, LibraryRecordRules.Json);
        return null;
    }

    internal static async Task<string?> ApplyAsync(ContextDb db, PortalEvent item, DateTimeOffset now, CancellationToken ct)
    {
        var record = JsonSerializer.Deserialize<LibraryRecord>(item.Facts, LibraryRecordRules.Json)!;
        var row = await db.LibraryRecords.FindAsync([record.Id], ct);
        if (row != null)
        {
            if (row.Version > record.Version) return null;
            if (row.Version == record.Version)
                return JsonSerializer.Serialize(LibraryCatalog.Read(row), LibraryRecordRules.Json) == item.Facts
                    ? null
                    : "version_conflict";

            // An existing manual record is handed over by receiving its exact baseline first.
            if (!await db.History.AnyAsync(x => x.Source == LibraryCatalog.Source && x.EntityType == LibraryCatalog.Kind &&
                    x.EntityId == row.Id && x.EntityVersion == row.Version, ct))
                return "library_legacy_conflict";
        }

        if (await db.LibraryRecords.AnyAsync(x => x.Id != record.Id &&
                (x.SourceUrl == record.SourceUrl || record.Isbn != null && x.Isbn == record.Isbn), ct))
            return "library_duplicate";

        await LibraryCatalog.SaveAsync(db, row, record, now, ct);
        return null;
    }

    internal static bool SameFacts(string left, string right)
    {
        using var a = JsonDocument.Parse(left);
        using var b = JsonDocument.Parse(right);
        return JsonElement.DeepEquals(a.RootElement, b.RootElement);
    }
}
