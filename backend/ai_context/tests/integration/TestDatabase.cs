using AiContext.Events;
using AiContext.Http;
using AiContext.Storage;
using Microsoft.Extensions.Options;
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

    public static RejectionArchive Archive() => new(Options.Create(new ContextSettings { ServiceKey = "local-test-key" }));

    public ContextDb Open() => new(_options);

    public async ValueTask DisposeAsync()
    {
        await using var db = Open();
        await db.Database.EnsureDeletedAsync();
    }
}
