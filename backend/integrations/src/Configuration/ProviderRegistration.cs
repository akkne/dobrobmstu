using Integrations.Application.Abstractions;
using Integrations.Infrastructure.Providers;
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
    }
}
