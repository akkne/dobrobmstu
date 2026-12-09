using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

using Microsoft.EntityFrameworkCore;
using Notifications.Infrastructure;

namespace Notifications;

public static class NotificationServices
{
    public static void AddNotifications(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddOptions<KafkaOptions>()
            .Bind(configuration.GetSection("Kafka"))
            .Validate(options => !string.IsNullOrWhiteSpace(options.BootstrapServers),
                "Kafka__BootstrapServers is required.")
            .ValidateOnStart();
        services.AddDbContext<NotificationDatabase>(options =>
            options.UseNpgsql(configuration.GetConnectionString("Notifications") ??
                new Npgsql.NpgsqlConnectionStringBuilder
                {
                    Host = "notifications-db",
                    Database = "notifications",
                    Username = "notifications",
                    Password = configuration["NOTIFICATIONS_DB_PASSWORD"]
                }.ConnectionString));
        services.AddHttpClient("sso", client =>
        {
            client.BaseAddress = new Uri(configuration["SSO_ORIGIN"] ?? "http://sso:8080");
            client.Timeout = TimeSpan.FromSeconds(5);
        }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { UseCookies = false, AllowAutoRedirect = false });
        services.AddSingleton(TimeProvider.System);
        services.AddScoped<Inbox>();
        services.AddHostedService<NotificationProbeConsumer>();
        services.AddHostedService<EventConsumer>();
        services.AddHostedService<DispatchWorker>();
    }
}
