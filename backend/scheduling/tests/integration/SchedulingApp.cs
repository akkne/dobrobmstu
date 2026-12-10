using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Scheduling.Infrastructure;

namespace Scheduling.Integration.Tests;

public sealed class SchedulingApp(bool publish = false, bool useRedis = true) : WebApplicationFactory<Program>
{
    public OwnerStub Owner { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:Database", Environment.GetEnvironmentVariable("SCHEDULING_TEST_DATABASE")
            ?? Environment.GetEnvironmentVariable("ConnectionStrings__Database") ?? throw new InvalidOperationException("Set SCHEDULING_TEST_DATABASE to a dedicated test database."));
        builder.UseSetting("Redis:ConnectionString", (useRedis ? Environment.GetEnvironmentVariable("SCHEDULING_TEST_REDIS") : null) ?? "127.0.0.1:1");
        builder.UseSetting("Kafka:BootstrapServers", Environment.GetEnvironmentVariable("SCHEDULING_TEST_KAFKA") ?? "127.0.0.1:1");
        builder.UseSetting("Logging:LogLevel:Default", "Warning");
        builder.UseSetting("Sso:BaseUrl", "http://sso:8080");
        builder.UseSetting("Directory:BaseUrl", "http://academic-directory:8080");
        builder.ConfigureServices(services =>
        {
            if (!publish)
            {
                var worker = services.Single(x => x.ServiceType == typeof(IHostedService) && x.ImplementationType == typeof(KafkaPublisher));
                services.Remove(worker);
            }
            foreach (var owner in new[] { "sso", "directory" })
                services.AddHttpClient(owner).ConfigurePrimaryHttpMessageHandler(() => Owner);
        });
    }
}
