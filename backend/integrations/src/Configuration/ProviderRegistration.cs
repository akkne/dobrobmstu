using Integrations.Application.Abstractions;
using Integrations.Infrastructure.Providers;
using Integrations.Infrastructure.Providers.Apple;
using Integrations.Infrastructure.Providers.Google;

namespace Integrations.Configuration;

internal static class ProviderRegistration
{
    internal static void AddCalendarProviders(this IServiceCollection services)
    {
        services.AddHttpClient(GoogleCalendarProvider.Key)
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
            {
                AllowAutoRedirect = false,
                UseCookies = false,
                ConnectTimeout = TimeSpan.FromSeconds(5),
                MaxConnectionsPerServer = 8,
                PooledConnectionLifetime = TimeSpan.FromMinutes(5)
            }).RemoveAllLoggers();

        services.AddSingleton<IIntegrationProvider>(serviceProvider =>
        {
            var client = serviceProvider.GetRequiredService<IHttpClientFactory>().CreateClient(GoogleCalendarProvider.Key);
            var clock = serviceProvider.GetRequiredService<TimeProvider>();
            var http = new ProviderHttp(client, clock);
            return new GoogleCalendarProvider(http, new GoogleOAuthClient(http, serviceProvider.GetRequiredService<IConfiguration>(), clock));
        });
        services.AddHttpClient(AppleCalDavProvider.Key)
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
            {
                AllowAutoRedirect = false,
                UseCookies = false,
                UseProxy = false,
                ConnectCallback = AppleCalendarNetwork.ConnectAsync,
                ConnectTimeout = TimeSpan.FromSeconds(5),
                MaxConnectionsPerServer = 4,
                PooledConnectionLifetime = TimeSpan.FromMinutes(3)
            }).RemoveAllLoggers();

        services.AddSingleton<IIntegrationProvider>(serviceProvider =>
        {
            var client = serviceProvider.GetRequiredService<IHttpClientFactory>().CreateClient(AppleCalDavProvider.Key);
            var clock = serviceProvider.GetRequiredService<TimeProvider>();
            return new AppleCalDavProvider(new ProviderHttp(client, clock), new IcsEventCodec(clock));
        });
    }
}
