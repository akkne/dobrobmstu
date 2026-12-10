using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using SupportService.Application;
using SupportService.Infrastructure;

namespace SupportService.Http;

internal static class ServiceSetup
{
    internal static void AddSupport(this WebApplicationBuilder builder)
    {
        builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 8192);
        var services = builder.Services;
        services.AddDbContext<SupportDb>(options => options.UseNpgsql(builder.Configuration.GetConnectionString("Database")
            ?? throw new InvalidOperationException("Set ConnectionStrings__Database")));
        services.AddOptions<SupportOptions>().BindConfiguration("Support")
            .Validate(x => !string.IsNullOrWhiteSpace(x.Kafka) && SupportOptions.IsOrigin(x.SsoOrigin) &&
                SupportOptions.IsOrigin(x.AiOrigin) && x.AiKey.Length >= 32 &&
                x.AiKey.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_'), "Check Support configuration.")
            .ValidateOnStart();

        services.AddSingleton(TimeProvider.System);
        services.AddScoped<TicketService>();
        services.AddScoped<ITicketStore, TicketStore>();
        services.AddHttpClient<SsoSession>((provider, client) =>
            Configure(client, provider.GetRequiredService<IOptions<SupportOptions>>().Value.SsoOrigin, 5))
            .ConfigurePrimaryHttpMessageHandler(NewHandler).RemoveAllLoggers();
        services.AddHttpClient<IAdviceClient, AdviceClient>((provider, client) =>
            Configure(client, provider.GetRequiredService<IOptions<SupportOptions>>().Value.AiOrigin, 330))
            .ConfigurePrimaryHttpMessageHandler(NewHandler).RemoveAllLoggers();
        services.AddHostedService<OutboxWorker>();
        services.AddHostedService<AdviceWorker>();
    }

    private static void Configure(HttpClient client, string origin, int seconds)
    {
        client.BaseAddress = new Uri(origin);
        client.Timeout = TimeSpan.FromSeconds(seconds);
        client.MaxResponseContentBufferSize = 16_384;
    }

    private static HttpClientHandler NewHandler() => new() { AllowAutoRedirect = false, UseCookies = false };
}
