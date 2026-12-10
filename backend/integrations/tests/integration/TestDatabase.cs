using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Integrations.Integration.Tests;

internal sealed class TestDatabase : IAsyncDisposable
{
    private readonly string _connectionString;

    public TestDatabase()
    {
        var connectionString = Environment.GetEnvironmentVariable("INTEGRATIONS_TEST_CONNECTION")
            ?? throw new InvalidOperationException("Set INTEGRATIONS_TEST_CONNECTION to an isolated local PostgreSQL test server.");
        _connectionString = new NpgsqlConnectionStringBuilder(connectionString)
        {
            Database = $"integrations_test_{Guid.NewGuid():N}",
            Pooling = false
        }.ConnectionString;
    }

    internal string ConnectionString => _connectionString;

    public IntegrationsDatabase Open() =>
        new(new DbContextOptionsBuilder<IntegrationsDatabase>().UseNpgsql(_connectionString).Options);

    public async ValueTask DisposeAsync()
    {
        await using var database = Open();
        await database.Database.EnsureDeletedAsync();
    }
}
