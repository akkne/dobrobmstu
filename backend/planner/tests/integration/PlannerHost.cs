using Confluent.Kafka;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using PersonalPlanner;
using Xunit;

namespace PersonalPlanner.Tests;

public sealed class PlannerHost : IAsyncLifetime
{
    private WebApplication _app = null!;
    private IProducer<string, string>? _broker;
    public OwnerStub Owners { get; } = new();
    public string Brokers { get; private set; } = "";
    public HttpClient Http { get; private set; } = null!;
    public IServiceScope Scope() => _app.Services.CreateScope();

    public async Task InitializeAsync()
    {
        var connection = Environment.GetEnvironmentVariable("ConnectionStrings__Database")
            ?? throw new InvalidOperationException("Set ConnectionStrings__Database to the dedicated Planner test database");
        Brokers = Environment.GetEnvironmentVariable("PLANNER_TEST_KAFKA") ?? "";
        if (Brokers.Length == 0)
        {
            var brokerConfig = new ProducerConfig();
            brokerConfig.Set("test.mock.num.brokers", "1");
            _broker = new ProducerBuilder<string, string>(brokerConfig).Build();
            using var admin = new DependentAdminClientBuilder(_broker.Handle).Build();
            var broker = admin.GetMetadata(TimeSpan.FromSeconds(5)).Brokers.Single();
            Brokers = $"{broker.Host}:{broker.Port}";
        }
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Logging.SetMinimumLevel(LogLevel.Warning);
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Database"] = connection,
            ["Kafka:BootstrapServers"] = Brokers,
            ["Redis:ConnectionString"] = Environment.GetEnvironmentVariable("PLANNER_TEST_REDIS") ?? "127.0.0.1:1",
            ["Sso:BaseUrl"] = "http://sso",
            ["Directory:BaseUrl"] = "http://directory",
            ["Scheduling:BaseUrl"] = "http://scheduling"
        });
        builder.Services.AddPlanner(builder.Configuration);
        foreach (var name in new[] { "Sso", "Directory", "Scheduling" })
            builder.Services.AddHttpClient(name).ConfigurePrimaryHttpMessageHandler(() => Owners);
        _app = builder.Build();
        _app.UsePlannerErrors();
        _app.MapPlanner();
        await _app.MigratePlannerAsync();
        await _app.MigratePlannerAsync();
        using (var scope = Scope()) Assert.False(scope.ServiceProvider.GetRequiredService<PlannerDb>().Database.HasPendingModelChanges());
        await _app.StartAsync();
        Http = _app.GetTestClient();
    }

    public async Task DisposeAsync()
    {
        Http?.Dispose();
        if (_app != null) { await _app.StopAsync(); await _app.DisposeAsync(); }
        _broker?.Dispose();
    }
}
