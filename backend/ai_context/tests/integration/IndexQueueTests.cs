using AiContext.Search;
using AiContext.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace AiContext.Tests;

public sealed class IndexQueueTests
{
    [Fact]
    public async Task IndexFailure_RestartReplayAndConcurrentUpdate_PreserveNewestJob()
    {
        await using var server = new TestDatabase();
        await using var db = server.Open();
        await db.Database.MigrateAsync();
        db.Projections.Add(new() { Source = "planner", EntityType = "task", EntityId = "a", EntityVersion = 2, Facts = "{}" });
        await db.SaveChangesAsync();
        await IndexQueue.ReplayAsync(db, TimeProvider.System, default);
        using var metrics = new IndexMetrics();
        var index = new IndexDouble();
        var queue = new IndexQueue(db, index, TimeProvider.System, metrics, NullLogger<IndexQueue>.Instance);
        index.OnWrite = _ => throw new HttpRequestException();
        Assert.True(await queue.ProcessOneAsync(default));
        Assert.False(await queue.ProcessOneAsync(default));
        Assert.Equal(1, (await db.IndexJobs.AsNoTracking().SingleAsync()).Attempts);
        await IndexQueue.ReplayAsync(db, TimeProvider.System, default);
        index.OnWrite = async p =>
        {
            Assert.Equal(2, p.EntityVersion);
            await using var concurrent = server.Open();
            await concurrent.Projections.ExecuteUpdateAsync(s => s.SetProperty(x => x.EntityVersion, 3));
            await concurrent.IndexJobs.ExecuteUpdateAsync(s => s.SetProperty(x => x.EntityVersion, 3));
        };
        Assert.True(await queue.ProcessOneAsync(default));
        Assert.Equal(3, (await db.IndexJobs.AsNoTracking().SingleAsync()).EntityVersion);
        index.OnWrite = p => { Assert.Equal(3, p.EntityVersion); return Task.CompletedTask; };
        Assert.True(await queue.ProcessOneAsync(default));
        Assert.Empty(await db.IndexJobs.ToListAsync());
        await IndexQueue.ReplayAsync(db, TimeProvider.System, default);
        Assert.True(await queue.ProcessOneAsync(default));
    }
}
