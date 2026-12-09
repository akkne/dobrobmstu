using System.Text;
using System.Text.Json;
using AiContext.Events;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace AiContext.Tests;

public sealed class IngestionTests
{
    [Fact]
    public async Task Store_ReplaysLateEventsAndRejectsConflictsDurably()
    {
        await using var server = new TestDatabase();
        await using (var setup = server.Open())
        {
            await setup.Database.MigrateAsync();
            await setup.Database.MigrateAsync();
            Assert.False(setup.Database.HasPendingModelChanges());
        }
        Delivery Message(int version, long offset) => new("scheduling.events.v1", 1, offset, "lesson/a"u8.ToArray(),
            JsonSerializer.SerializeToUtf8Bytes(new
            {
                eventId = Guid.NewGuid(),
                source = "scheduling",
                entityType = "lesson",
                entityId = "a",
                entityVersion = version,
                type = version == 3 ? "LessonDeleted" : "LessonCreated",
                occurredAt = DateTimeOffset.UtcNow,
                schemaVersion = 1,
                data = new { roomId = "r1" }
            }));
        var third = Message(3, 10);
        async Task Store(Delivery d)
        {
            await using var db = server.Open();
            await new EventSink(db, TimeProvider.System, TestDatabase.Archive()).StoreAsync(d, default);
        }
        await Store(third);
        await using (var older = server.Open())
            await older.History.ExecuteUpdateAsync(set => set.SetProperty(x => x.Facts, "{}"));
        await Store(third with { Offset = 11 });
        await using (var check = server.Open()) Assert.Equal(2, (await check.Projections.SingleAsync()).MissingVersions);
        await Store(Message(1, 12));
        await Store(Message(2, 13));
        await Store(Message(3, 14));
        var invalid = third with { Key = Encoding.UTF8.GetBytes("wrong"), Offset = 15 };
        await Store(invalid);
        await Store(invalid);
        await using var result = server.Open();
        var latest = await result.Projections.SingleAsync();
        Assert.Equal(3, latest.EntityVersion);
        Assert.True(latest.Suppressed);
        Assert.Equal("{}", latest.Facts);
        Assert.Equal(0, latest.MissingVersions);
        Assert.Equal(3, await result.History.CountAsync());
        Assert.Equal(3, (await result.IndexJobs.SingleAsync()).EntityVersion);
        var rejection = await result.Rejected.SingleAsync(x => x.Offset == 15);
        var archived = TestDatabase.Archive().Open(rejection);
        Assert.Equal(invalid.Key, archived.Key);
        Assert.Equal(invalid.Value, archived.Value);
        Assert.DoesNotContain("LessonDeleted", Encoding.UTF8.GetString(rejection.Archive!));
        Assert.Equal(["key", "version_conflict"], await result.Rejected.OrderBy(x => x.Reason).Select(x => x.Reason).ToArrayAsync());
    }
}
