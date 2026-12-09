using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Configuration;

public static class ServiceRegistration
{
    public static IServiceCollection AddIntegrations(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddOptions<IntegrationSettings>()
            .Configure(settings => configuration.GetSection("Integrations").Bind(settings))
            .Validate(IntegrationSettings.IsValid, "Invalid integrations run mode or limits.")
            .ValidateOnStart();

        var connectionString = IntegrationSettings.GetConnectionString(name => configuration[name.Replace("__", ":")]);
        services.AddDbContext<IntegrationsDatabase>(options => options.UseNpgsql(connectionString));
        services.AddHealthChecks().AddCheck<DatabaseReadinessCheck>("database");
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<ProviderRegistry>();
        services.AddSingleton<ICapabilityRegistry>(services => services.GetRequiredService<ProviderRegistry>());
        services.AddScoped<IConnectionStore, ConnectionStore>();
        services.AddScoped<ConnectionManager>();
        return services;
    }
}
