using System.Text;
using System.Text.Json;
using AiContext.Events;
using AiContext.Library;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AiContext.Tests;

public sealed class LibraryIngestionTests
{
    [Fact]
    public async Task Store_AdoptsLegacyBaselineAndPreservesCurrentVersionAcrossReplays()
    {
        await using var server = new TestDatabase();
        var now = DateTimeOffset.UtcNow;
        var baseline = new LibraryRecord("bmstu-123", "Original title", ["Author"], 2000, "978-5-7038-6184-4",
            null, [], "https://library.bmstu.ru/Catalog/Details/123", "catalog", "Fixture", now, 1);
        await using (var setup = server.Open())
        {
            await setup.Database.MigrateAsync();
            var legacy = new LibraryCatalog(setup, null!, TimeProvider.System);
            await using var fixture = new MemoryStream(JsonSerializer.SerializeToUtf8Bytes(new[] { baseline }, JsonSerializerOptions.Web));
            Assert.Equal(1, await legacy.ImportAsync(fixture, default));
        }

        Delivery Message(LibraryRecord record, long offset, long? envelopeVersion = null, Guid? id = null) =>
            new("library.events.v1", 1, offset, Encoding.UTF8.GetBytes($"book/{record.Id}"),
                JsonSerializer.SerializeToUtf8Bytes(new
                {
                    eventId = id ?? Guid.NewGuid(),
                    source = "library",
                    entityType = "book",
                    entityId = record.Id,
                    entityVersion = envelopeVersion ?? record.Version,
                    type = record.Version == 1 ? "BookCreated" : record.Withdrawn ? "BookRevoked" : "BookUpdated",
                    occurredAt = now,
                    schemaVersion = 1,
                    data = record
                }, JsonSerializerOptions.Web));

        async Task StoreAsync(Delivery delivery)
        {
            await using var db = server.Open();
            await new EventSink(db, TimeProvider.System, TestDatabase.Archive()).StoreAsync(delivery, default);
        }

        var update = baseline with { Version = 3, Title = "Current title" };
        await StoreAsync(Message(update, 1)); // A higher version alone cannot transfer manual ownership.
        await StoreAsync(Message(baseline, 2));
        var accepted = Message(update, 3);
        await StoreAsync(accepted);
        await StoreAsync(accepted with { Offset = 4 });
        var eventId = JsonDocument.Parse(accepted.Value!).RootElement.GetProperty("eventId").GetGuid();
        await StoreAsync(Message(update with { Title = "Changed replay" }, 5, id: eventId));
        await StoreAsync(Message(update with { Title = "Conflicting version" }, 6));
        await StoreAsync(Message(baseline with { Version = 2, Title = "Stale version" }, 7));
        await StoreAsync(Message(update with { Version = 4 }, 8, envelopeVersion: 5));
        await StoreAsync(Message(update with { Version = 4, Withdrawn = true }, 9));
        await StoreAsync(Message(baseline with
        {
            Id = "bmstu-456",
            SourceUrl = "https://library.bmstu.ru/Catalog/Details/456"
        }, 10));

        await using var result = server.Open();
        var row = await result.LibraryRecords.SingleAsync();
        Assert.Equal(4, row.Version);
        Assert.True(row.Withdrawn);
        Assert.Equal("Current title", LibraryCatalog.Read(row).Title);
        Assert.Equal(4, await result.History.CountAsync());
        Assert.Empty(await result.Projections.ToListAsync());
        Assert.Equal(4, (await result.IndexJobs.SingleAsync()).EntityVersion);
        Assert.Equal(["library_legacy_conflict", "event_id_conflict", "version_conflict", "library_identity", "library_duplicate"],
            await result.Rejected.OrderBy(x => x.Offset).Select(x => x.Reason).ToArrayAsync());
    }
}
