using System.Threading.RateLimiting;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Http;
using Integrations.Infrastructure.Jobs;
using Integrations.Infrastructure.Security;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

namespace Integrations.Configuration;

public static class ServiceRegistration
{
    public static IServiceCollection AddIntegrations(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddOptions<IntegrationSettings>()
            .Bind(configuration.GetSection("Integrations"))
            .Configure(settings => settings.RunMode = configuration.GetValue<string>("mode",
                configuration.GetValue("INTEGRATIONS_RUN_MODE", "all")))
            .Validate(IntegrationSettings.IsValid, "Invalid integrations run mode or limits.")
            .ValidateOnStart();

        services.AddDbContext<IntegrationsDatabase>((provider, options) =>
        {
            var runtime = provider.GetRequiredService<IConfiguration>();
            options.UseNpgsql(IntegrationSettings.GetConnectionString(name => runtime[name.Replace("__", ":")]));
        });
        services.AddHealthChecks().AddCheck<DatabaseReadinessCheck>("database");
        services.AddSingleton(TimeProvider.System);
        services.AddCalendarProviders();
        services.AddSingleton<ProviderRegistry>();
        services.AddSingleton<ICapabilityRegistry>(services => services.GetRequiredService<ProviderRegistry>());
        services.AddSingleton<ProviderAvailability>();
        services.AddSingleton<IMasterKeyProvider>(_ => ReadMasterKeys(configuration));
        services.AddSingleton<AesGcmEnvelopeProtector>();
        services.AddSingleton<CredentialProtector>();
        services.AddScoped<CredentialManager>();
        services.AddScoped<CommandReceipts>();
        services.AddScoped<OAuthStateStore>();
        services.AddScoped<ConnectionAuthorizationStore>();
        services.AddScoped<AuthenticationManager>();
        services.AddScoped<IConnectionStore, ConnectionStore>();
        services.AddScoped<ConnectionManager>();
        services.AddScoped<ICalendarDomainPort, IntegrationCalendarStore>();
        services.AddScoped<SyncJobQueue>();
        services.AddScoped<SyncWriteGuard>();
        services.AddScoped<SyncEventReconciler>();
        services.AddScoped<SynchronizationEngine>();
        services.AddScoped<PeriodicSyncScheduler>();
        services.AddScoped<WebhookManager>();
        services.AddScoped<CalendarDiscovery>();
        services.AddScoped<DisconnectProcessor>();
        services.AddScoped<ConnectionControls>();
        services.AddScoped<SyncConfigurationManager>();
        services.AddScoped<CalendarEventCommands>();
        services.AddScoped<ConflictManager>();
        services.AddScoped<RequireAccountFilter>();
        services.AddScoped<SsoIdentityClient>();
        services.AddHttpClient(SsoIdentityClient.ClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(5);
            client.MaxResponseContentBufferSize = 64 * 1024;
        }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false
        }).RemoveAllLoggers();
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy("integrations", context => RateLimitPartition.GetFixedWindowLimiter(
                context.Request.Path.StartsWithSegments("/api/v1/integrations/webhooks") ? "webhooks" : "api",
                partition => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = partition == "webhooks" ? 3000 : 600,
                    Window = TimeSpan.FromMinutes(1)
                }));
        });
        services.AddScoped<IntegrationOutbox>();
        services.AddHostedService<SyncWorker>();
        services.AddHostedService<IntegrationMaintenance>();
        if (configuration["Kafka:BootstrapServers"] is { Length: > 0 })
        {
            services.AddSingleton<IIntegrationEventTransport, KafkaIntegrationEventTransport>();
            services.AddHostedService<IntegrationOutboxPublisher>();
        }
        if (configuration["OTEL_EXPORTER_OTLP_ENDPOINT"] is { Length: > 0 })
        {
            services.AddOpenTelemetry().ConfigureResource(resource => resource.AddService("integrations"))
                .WithMetrics(metrics => metrics.AddMeter(IntegrationTelemetry.InstrumentationName).AddOtlpExporter())
                .WithTracing(traces => traces.AddSource(IntegrationTelemetry.InstrumentationName).AddOtlpExporter());
        }
        return services;
    }

    internal static IMasterKeyProvider ReadMasterKeys(IConfiguration configuration) =>
        new EnvironmentMasterKeyProvider(configuration["INTEGRATIONS_MASTER_KEYS"],
            configuration["INTEGRATIONS_ACTIVE_MASTER_KEY_ID"]);
}
