using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Infrastructure.Jobs;
using Integrations.Infrastructure.Security;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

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

        var connectionString = IntegrationSettings.GetConnectionString(name => configuration[name.Replace("__", ":")]);
        services.AddDbContext<IntegrationsDatabase>(options => options.UseNpgsql(connectionString));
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
        if (configuration.GetValue<string>("mode", configuration.GetValue("INTEGRATIONS_RUN_MODE", "all")) != "api")
        {
            services.AddHostedService<SyncWorker>();
        }
        return services;
    }

    internal static IMasterKeyProvider ReadMasterKeys(IConfiguration configuration) =>
        new EnvironmentMasterKeyProvider(configuration["INTEGRATIONS_MASTER_KEYS"],
            configuration["INTEGRATIONS_ACTIVE_MASTER_KEY_ID"]);
}
