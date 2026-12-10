using Integrations.Domain;
using Integrations.Infrastructure.Jobs;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace Integrations.Integration.Tests;

public sealed class SyncJobQueueTests
{
    [Fact]
    public async Task Claim_WhenWorkersCompete_OneClaimsTheJob()
    {
        await using var test = new TestDatabase();
        await using var setup = test.Open();
        await setup.Database.MigrateAsync();
        var now = TimeProvider.System.GetUtcNow();
        var connection = new IntegrationConnection
        {
            Id = Guid.NewGuid(),
            OwnerAccountId = Guid.NewGuid(),
            ProviderKey = "test_calendar",
            ExternalAccountId = "test",
            ExternalAccountLabel = "Test",
            CreatedAt = now
        };
        connection.TryTransition(ConnectionStatus.Connected, now);
        setup.IntegrationConnections.Add(connection);
        var setupQueue = new SyncJobQueue(setup, TimeProvider.System);
        var original = await setupQueue.EnqueueAsync(connection.OwnerAccountId, connection.Id, null, JobKinds.Discover,
            CancellationToken.None);
        await setup.SaveChangesAsync();

        async Task<Guid?> ClaimAsync()
        {
            await using var database = test.Open();
            var job = await new SyncJobQueue(database, TimeProvider.System).ClaimAsync(Guid.NewGuid(), CancellationToken.None);
            return job?.Id;
        }

        var claimed = await Task.WhenAll(ClaimAsync(), ClaimAsync());
        Assert.Equal(original.Id, Assert.Single(claimed, id => id.HasValue));
    }

    [Fact]
    public async Task Claim_WhenWorkerStops_ExpiredLeaseCanBeRecovered()
    {
        await using var test = new TestDatabase();
        await using var setup = test.Open();
        await setup.Database.MigrateAsync();
        var time = TimeProvider.System;
        var now = time.GetUtcNow();
        var connection = new IntegrationConnection
        {
            Id = Guid.NewGuid(),
            OwnerAccountId = Guid.NewGuid(),
            ProviderKey = "test_calendar",
            ExternalAccountId = "test",
            ExternalAccountLabel = "Test",
            CreatedAt = now
        };
        connection.TryTransition(ConnectionStatus.Connected, now);
        setup.IntegrationConnections.Add(connection);
        var queue = new SyncJobQueue(setup, time);
        var added = await queue.EnqueueAsync(connection.OwnerAccountId, connection.Id, null, JobKinds.Discover, CancellationToken.None);
        await setup.SaveChangesAsync();

        var stoppedWorker = Guid.NewGuid();
        var restartedWorker = Guid.NewGuid();
        var first = Assert.IsType<IntegrationSyncJob>(await queue.ClaimAsync(stoppedWorker, CancellationToken.None));
        Assert.Equal(added.Id, first.Id);
        await setup.IntegrationSyncJobs.Where(row => row.Id == first.Id)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.LockedUntil, now.AddSeconds(-1)));

        await using var resumed = test.Open();
        var recoveredQueue = new SyncJobQueue(resumed, time);
        var second = Assert.IsType<IntegrationSyncJob>(await recoveredQueue.ClaimAsync(restartedWorker, CancellationToken.None));
        Assert.Equal(added.Id, second.Id);
        Assert.Equal(2, second.Attempt);
        await recoveredQueue.FinishAsync(added.Id, stoppedWorker, null, false, CancellationToken.None);
        Assert.Equal(JobStatuses.Running, (await resumed.IntegrationSyncJobs.AsNoTracking().SingleAsync()).Status);
        await recoveredQueue.FinishAsync(added.Id, restartedWorker, null, false, CancellationToken.None);
        Assert.Equal(JobStatuses.Succeeded, (await resumed.IntegrationSyncJobs.AsNoTracking().SingleAsync()).Status);
    }
}
