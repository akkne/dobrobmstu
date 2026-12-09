using System.Security.Cryptography;
using System.Text.Json;
using AiContext.Events;
using AiContext.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace AiContext.Tests;

public sealed class RejectionReplayTests
{
    [Fact]
    public async Task Recovery_ReplaysPreviouslyUnsupportedEnvelopeWithOriginalIdentity()
    {
        await using var server = new TestDatabase();
        var services = new ServiceCollection().AddDbContext<ContextDb>(x => x.UseNpgsql(server.ConnectionString))
            .AddSingleton(TimeProvider.System).AddSingleton(TestDatabase.Archive()).AddScoped<IEventSink, EventSink>();
        await using var provider = services.BuildServiceProvider();
        await using var scope = provider.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ContextDb>();
        await db.Database.MigrateAsync();
        var eventId = Guid.NewGuid();
        var payload = JsonSerializer.SerializeToUtf8Bytes(new
        {
            eventId,
            source = "planner",
            entityType = "task",
            entityId = "a",
            entityVersion = 1,
            type = "TaskCreated",
            occurredAt = DateTimeOffset.UtcNow,
            schemaVersion = 1,
            data = new { note = "private" }
        });
        var original = new Delivery("planner.events.v1", 1, 15, "task/a"u8.ToArray(), payload);
        db.Rejected.Add(new()
        {
            Topic = original.Topic,
            Partition = original.Partition,
            Offset = original.Offset,
            Reason = "schema",
            Sha256 = Convert.ToHexString(SHA256.HashData(payload)),
            Archive = TestDatabase.Archive().Seal(original)
        });
        await db.SaveChangesAsync();
        for (var i = 0; i < 2; i++)
            Assert.True(await RecoveryCommands.RunAsync(["replay-rejection", "planner.events.v1", "1", "15"], scope.ServiceProvider, default));
        Assert.Equal(eventId, (await db.History.SingleAsync()).EventId);
        Assert.NotNull((await db.Rejected.SingleAsync()).ResolvedAt);
        Assert.Equal("{}", (await db.Projections.SingleAsync()).Facts);
        Assert.Single(await db.IndexJobs.ToArrayAsync());
    }
}
