using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using News.Infrastructure;
using Npgsql;
using Xunit;

namespace News.Tests.Integration;

public sealed class NewsFixture : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly string _connection = new NpgsqlConnectionStringBuilder(
        Environment.GetEnvironmentVariable("NEWS_TEST_CONNECTION") ??
        throw new InvalidOperationException("Set NEWS_TEST_CONNECTION to an isolated PostgreSQL server."))
    {
        Database = $"news_test_{Guid.NewGuid():N}",
        Pooling = false
    }.ConnectionString;

    internal NewsDb OpenDb() => new(new DbContextOptionsBuilder<NewsDb>().UseNpgsql(_connection).Options);

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("NEWS_DB_CONNECTION", _connection);
        builder.UseSetting("NEWS_PORTAL_ORIGIN", "https://portal.example.test");
        builder.ConfigureTestServices(services =>
            services.AddHttpClient("SsoSession").ConfigurePrimaryHttpMessageHandler(() => new TestIdentity()));
    }

    public async Task InitializeAsync()
    {
        await using var db = OpenDb();
        await db.Database.MigrateAsync();
        await db.Database.MigrateAsync();
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await base.DisposeAsync();
        await using var db = OpenDb();
        await db.Database.EnsureDeletedAsync();
    }
}
