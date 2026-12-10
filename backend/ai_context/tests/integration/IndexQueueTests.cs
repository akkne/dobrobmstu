using System.Diagnostics.Metrics;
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
        var outcomes = new List<string>();
        var durations = new List<double>();
        using var listener = new MeterListener();
        listener.InstrumentPublished = (instrument, source) =>
        {
            if (instrument.Meter.Name == "AiContext.Index") source.EnableMeasurementEvents(instrument);
        };
        listener.SetMeasurementEventCallback<long>((instrument, value, tags, state) =>
        {
            Assert.Equal("ai_context_index_attempts", instrument.Name);
            Assert.Equal(1, value);
            outcomes.Add((string)Assert.Single(tags.ToArray()).Value!);
        });
        listener.SetMeasurementEventCallback<double>((instrument, value, tags, state) =>
        {
            Assert.Equal("ai_context_index_duration", instrument.Name);
            durations.Add(value);
        });
        listener.Start();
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
        Assert.Equal(["error", "success", "success", "success"], outcomes);
        Assert.Equal(outcomes.Count, durations.Count);
        Assert.All(durations, duration => Assert.True(duration >= 0));
    }
}
