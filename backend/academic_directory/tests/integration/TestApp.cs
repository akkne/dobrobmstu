using AcademicDirectory.Application;
using AcademicDirectory.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Npgsql;
using Xunit;

namespace AcademicDirectory.Tests;

internal sealed class TestApp(bool liveTransport = false) : WebApplicationFactory<DirectoryDb>
{
    private readonly string _connection = new NpgsqlConnectionStringBuilder(
        Environment.GetEnvironmentVariable("ACADEMIC_DIRECTORY_TEST_CONNECTION") ??
        throw new InvalidOperationException("Set ACADEMIC_DIRECTORY_TEST_CONNECTION to the PostgreSQL test server."))
    { Database = $"directory_test_{Guid.NewGuid():N}", Pooling = false }.ConnectionString;

    public FakeSso Sso { get; } = new();
    public FakeGradebookSchedule Schedule { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:Database", _connection);
        builder.UseSetting("Sso:BaseUrl", "http://sso.test");
        builder.UseSetting("Redis:ConnectionString", liveTransport ? Environment.GetEnvironmentVariable("ACADEMIC_DIRECTORY_TEST_REDIS") : "127.0.0.1:1");
        if (liveTransport) builder.UseSetting("Kafka:BootstrapServers", Environment.GetEnvironmentVariable("ACADEMIC_DIRECTORY_TEST_KAFKA"));
        builder.ConfigureServices(services =>
        {
            if (!liveTransport) services.Remove(services.Single(s => s.ServiceType == typeof(IHostedService) && s.ImplementationType == typeof(OutboxPublisher)));
            services.AddHttpClient<SsoClient>().ConfigurePrimaryHttpMessageHandler(() => Sso);
            services.AddHttpClient<IGradebookSchedule, GradebookScheduleClient>().ConfigurePrimaryHttpMessageHandler(() => Schedule);
            services.AddSingleton<TimeProvider>(new TestClock());
        });
    }

    public DirectoryDb Open() => new(new DbContextOptionsBuilder<DirectoryDb>().UseNpgsql(_connection).Options);

    public async Task<HttpClient> StartAsync()
    {
        var client = CreateClient(new() { BaseAddress = new Uri("http://localhost/api/v1/"), HandleCookies = false });
        await using var db = Open();
        Assert.False(db.Database.HasPendingModelChanges());
        await db.Database.MigrateAsync();
        Assert.Empty(await db.Database.GetPendingMigrationsAsync());
        return client;
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        await using var db = Open();
        await db.Database.EnsureDeletedAsync();
    }
}
