using Integrations.Domain;
using Integrations.Infrastructure.Jobs;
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
}
