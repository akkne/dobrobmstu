using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Routing.Application;
using Routing.Infrastructure;
using Xunit;

namespace Routing.Tests;

internal sealed class RoutingApp : WebApplicationFactory<Program>
{
    private readonly string _connection = new NpgsqlConnectionStringBuilder(
        Environment.GetEnvironmentVariable("ROUTING_TEST_DATABASE") ??
        throw new InvalidOperationException("Set ROUTING_TEST_DATABASE to a separate PostgreSQL test server."))
    { Database = $"routing_test_{Guid.NewGuid():N}", Pooling = false }.ConnectionString;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:Database", _connection);
        builder.UseSetting("Routing:SsoOrigin", "https://sso.example.test");
        builder.ConfigureServices(services =>
            services.AddHttpClient<Routing.Http.SsoSession>().ConfigurePrimaryHttpMessageHandler(() => new SsoStub()));
    }

    internal async Task<HttpClient> StartAsync()
    {
        await using var scope = Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<RoutingDb>();
        await db.Database.MigrateAsync();
        Assert.False(db.Database.HasPendingModelChanges());
        await db.Database.MigrateAsync();
        return CreateClient(new() { BaseAddress = new Uri("https://localhost") });
    }

    internal async Task<T> EditAsync<T>(Func<MapPublisher, Task<T>> action)
    {
        await using var scope = Services.CreateAsyncScope();
        return await action(scope.ServiceProvider.GetRequiredService<MapPublisher>());
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        await using var db = new RoutingDb(new DbContextOptionsBuilder<RoutingDb>().UseNpgsql(_connection).Options);
        await db.Database.EnsureDeletedAsync();
    }
}
