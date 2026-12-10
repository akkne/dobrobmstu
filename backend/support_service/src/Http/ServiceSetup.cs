using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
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
            .Validate(options => options.IsValid(), "Check Support configuration.")
            .ValidateOnStart();

        services.AddSingleton(TimeProvider.System);
        services.AddRateLimiter(options =>
        {
            options.AddFixedWindowLimiter(SupportEndpoints.AccessRequestsPolicy, limiter =>
            {
                limiter.PermitLimit = 30;
                limiter.Window = TimeSpan.FromMinutes(1);
            });
            options.OnRejected = async (rejection, _) =>
            {
                var http = rejection.HttpContext;
                http.Response.Headers.CacheControl = "no-store";
                if (rejection.Lease.TryGetMetadata(MetadataName.RetryAfter, out var delay))
                    http.Response.Headers.RetryAfter = Math.Ceiling(delay.TotalSeconds).ToString(System.Globalization.CultureInfo.InvariantCulture);
                await SupportEndpoints.Error(http, 429, "rate_limited").ExecuteAsync(http);
            };
        });
        services.AddScoped<TicketService>();
        services.AddScoped<WorkService>();
        services.AddScoped<IWorkStore, WorkStore>();
        services.AddScoped<ITicketStore, TicketStore>();
        services.AddHttpClient<SsoSession>((provider, client) =>
            Configure(client, provider.GetRequiredService<IOptions<SupportOptions>>().Value.SsoOrigin, 5))
            .ConfigurePrimaryHttpMessageHandler(NewHandler).RemoveAllLoggers();
        services.AddHostedService<OutboxWorker>();
        if (builder.Configuration.GetValue("Support:AiEnabled", true))
        {
            services.AddHttpClient<IAdviceClient, AdviceClient>((provider, client) =>
                Configure(client, provider.GetRequiredService<IOptions<SupportOptions>>().Value.AiOrigin, 330))
                .ConfigurePrimaryHttpMessageHandler(NewHandler).RemoveAllLoggers();
            services.AddHostedService<AdviceWorker>();
        }
    }

    private static void Configure(HttpClient client, string origin, int seconds)
    {
        client.BaseAddress = new Uri(origin);
        client.Timeout = TimeSpan.FromSeconds(seconds);
        client.MaxResponseContentBufferSize = 16_384;
    }

    private static HttpClientHandler NewHandler() => new() { AllowAutoRedirect = false, UseCookies = false };
}
