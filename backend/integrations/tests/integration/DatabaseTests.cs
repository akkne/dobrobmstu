using Integrations.Domain;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Xunit;

namespace Integrations.Integration.Tests;

public sealed class DatabaseTests
{
    [Fact]
    public async Task Migrations_WhenRunTwice_ApplyAllAndMatchTheModel()
    {
        await using var test = new TestDatabase();
        await using var database = test.Open();
        await database.Database.MigrateAsync();
        await database.Database.MigrateAsync();

        Assert.Equal(3, (await database.Database.GetAppliedMigrationsAsync()).Count());
        Assert.Empty(await database.Database.GetPendingMigrationsAsync());
        Assert.False(database.Database.HasPendingModelChanges());
    }

    [Fact]
    public async Task Connections_WhenDifferentOwnersConnectSameAccount_AreAllowed()
    {
        await using var test = new TestDatabase();
        await using var database = test.Open();
        await database.Database.MigrateAsync();

        var owner = Guid.NewGuid();
        database.IntegrationConnections.AddRange(Connection(owner, "first"), Connection(owner, "second"),
            Connection(Guid.NewGuid(), "first"));
        await database.SaveChangesAsync();

        database.IntegrationConnections.Add(Connection(owner, "first"));
        var error = await Assert.ThrowsAsync<DbUpdateException>(() => database.SaveChangesAsync());
        Assert.Equal(PostgresErrorCodes.UniqueViolation, Assert.IsType<PostgresException>(error.InnerException).SqlState);
    }

    [Fact]
    public async Task Config_WhenResourceBelongsToAnotherConnection_RejectsTheWrite()
    {
        await using var test = new TestDatabase();
        await using var database = test.Open();
        await database.Database.MigrateAsync();

        var first = Connection(Guid.NewGuid(), "first");
        var second = Connection(Guid.NewGuid(), "second");
        var resource = new ExternalResource
        {
            Id = Guid.NewGuid(),
            ConnectionId = second.Id,
            ExternalResourceId = "calendar",
            DisplayName = "Test"
        };
        database.IntegrationConnections.AddRange(first, second);
        database.ExternalResources.Add(resource);
        await database.SaveChangesAsync();

        database.IntegrationSyncConfigs.Add(new()
        {
            Id = Guid.NewGuid(),
            OwnerAccountId = first.OwnerAccountId,
            ConnectionId = first.Id,
            ExternalResourceId = resource.Id,
            InternalTargetKind = "personal_calendar",
            InternalTargetId = "personal"
        });
        var error = await Assert.ThrowsAsync<DbUpdateException>(() => database.SaveChangesAsync());
        Assert.Equal(PostgresErrorCodes.ForeignKeyViolation, Assert.IsType<PostgresException>(error.InnerException).SqlState);
    }

    private static IntegrationConnection Connection(Guid owner, string externalId)
    {
        var now = new DateTimeOffset(2026, 12, 10, 0, 0, 0, TimeSpan.Zero);
        var connection = new IntegrationConnection
        {
            Id = Guid.NewGuid(),
            OwnerAccountId = owner,
            ProviderKey = "test_calendar",
            ExternalAccountId = externalId,
            ExternalAccountLabel = "Test",
            CreatedAt = now
        };
        connection.TryTransition(ConnectionStatus.Connected, now);
        return connection;
    }
}
