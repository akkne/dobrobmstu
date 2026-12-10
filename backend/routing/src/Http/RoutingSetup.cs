using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;
using Routing.Application;
using Routing.Infrastructure;

namespace Routing.Http;

internal static class RoutingSetup
{
    internal static void AddRoutingService(this WebApplicationBuilder builder)
    {
        var connection = builder.Configuration.GetConnectionString("Database");
        if (string.IsNullOrWhiteSpace(connection))
        {
            var password = builder.Configuration["ROUTING_DB_PASSWORD"];
            if (string.IsNullOrEmpty(password))
                throw new InvalidOperationException("Set ConnectionStrings__Database or ROUTING_DB_PASSWORD.");
            connection = new NpgsqlConnectionStringBuilder
            {
                Host = "routing-db",
                Database = "routing",
                Username = "routing",
                Password = password,
            }.ConnectionString;
        }
        builder.Services.AddDbContext<RoutingDb>(options => options.UseNpgsql(connection));
        builder.Services.AddScoped<IRoutingStore, RoutingStore>();
        builder.Services.AddSingleton<RoutingSnapshotCache>();
        builder.Services.AddScoped<RoutingQueries>();
        builder.Services.AddScoped<MapPublisher>();
        builder.Services.AddSingleton(TimeProvider.System);
        builder.Services.AddOptions<RoutingOptions>().BindConfiguration("Routing")
            .Validate(options => RoutingOptions.IsOrigin(options.SsoOrigin), "Configure a trusted Routing:SsoOrigin.")
            .ValidateOnStart();
        builder.Services.AddHttpClient<SsoSession>((provider, client) =>
        {
            client.BaseAddress = new Uri(provider.GetRequiredService<IOptions<RoutingOptions>>().Value.SsoOrigin);
            client.Timeout = TimeSpan.FromSeconds(5);
            client.MaxResponseContentBufferSize = 128 * 1024;
        }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false });
        builder.Services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = true);
        builder.WebHost.ConfigureKestrel(server => server.Limits.MaxRequestBodySize = 32 * 1024);
    }
}
