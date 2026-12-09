using AiContext.Storage;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace AiContext.Tests;

internal sealed class TestDatabase : IAsyncDisposable
{
    private readonly DbContextOptions<ContextDb> _options;

    public string ConnectionString { get; }

    public TestDatabase()
    {
        var connection = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable("AI_CONTEXT_TEST_DATABASE")
            ?? throw new InvalidOperationException("Set AI_CONTEXT_TEST_DATABASE to a test server with CREATEDB privileges"));
        connection.Database = $"ai_context_test_{Guid.NewGuid():N}";
        ConnectionString = connection.ConnectionString;
        _options = new DbContextOptionsBuilder<ContextDb>().UseNpgsql(connection.ConnectionString).Options;
    }

    public ContextDb Open() => new(_options);

    public async ValueTask DisposeAsync()
    {
        await using var db = Open();
        await db.Database.EnsureDeletedAsync();
    }
}
