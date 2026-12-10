using Confluent.Kafka;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Scheduling.Application;
using StackExchange.Redis;

namespace Scheduling.Infrastructure;

public static class Registration
{
    public static void AddScheduling(this WebApplicationBuilder builder)
    {
        var services = builder.Services;
        services.AddOptions<SchedulingSettings>().Configure<IConfiguration>((settings, config) =>
        {
            settings.Database = config.GetConnectionString("Database") ?? "";
            settings.Kafka = config["Kafka:BootstrapServers"] ?? "";
            settings.Redis = config["Redis:ConnectionString"] ?? "";
            settings.Sso = SchedulingSettings.Origin(config["Sso:BaseUrl"]);
            settings.Directory = SchedulingSettings.Origin(config["Directory:BaseUrl"]);
        }).Validate(x => !string.IsNullOrWhiteSpace(x.Database), "Set ConnectionStrings__Database.")
          .Validate(x => !string.IsNullOrWhiteSpace(x.Kafka), "Set Kafka__BootstrapServers.")
          .Validate(x => !string.IsNullOrWhiteSpace(x.Redis), "Set Redis__ConnectionString.")
          .Validate(x => x.Sso != null && x.Directory != null, "Configure trusted SSO and Directory HTTP(S) origins.")
          .ValidateOnStart();
        services.AddDbContext<SchedulingDb>((provider, options) =>
            options.UseNpgsql(provider.GetRequiredService<IOptionsSnapshot<SchedulingSettings>>().Value.Database));
        services.Configure<RouteHandlerOptions>(o => o.ThrowOnBadRequest = true);
        services.AddHttpContextAccessor();
        Owner("sso", settings => settings.Sso!);
        Owner("directory", settings => settings.Directory!);
        services.AddScoped<IOwners, Owners>();
        services.AddScoped<ICommands, CommandStore>();
        services.AddScoped<Placements>();
        services.AddScoped<EventWriter>();
        services.AddScoped<LessonCommands>();
        services.AddScoped<RequestCommands>();
        services.AddScoped<ScheduleReads>();
        services.AddScoped<CatalogScheduleReads>();
        services.AddScoped<CatalogScheduleImporter>();
        services.AddScoped<AdminRequestReads>();
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<IConnectionMultiplexer>(provider =>
        {
            var options = ConfigurationOptions.Parse(provider.GetRequiredService<IOptions<SchedulingSettings>>().Value.Redis);
            options.AbortOnConnectFail = false;
            options.ConnectRetry = 0;
            options.ConnectTimeout = 400;
            options.AsyncTimeout = 400;
            options.BacklogPolicy = BacklogPolicy.FailFast;
            return ConnectionMultiplexer.Connect(options);
        });
        services.AddSingleton<ScheduleCache>();
        services.AddSingleton<IProducer<string, string>>(provider => new ProducerBuilder<string, string>(new ProducerConfig
        {
            BootstrapServers = provider.GetRequiredService<IOptions<SchedulingSettings>>().Value.Kafka,
            EnableIdempotence = true,
            Acks = Acks.All,
            MessageTimeoutMs = 5000
        }).Build());
        services.AddSingleton<IEventTransport, KafkaTransport>();
        services.AddScoped<OutboxDispatcher>();
        services.AddHostedService<KafkaPublisher>();

        void Owner(string name, Func<SchedulingSettings, Uri> address)
        {
            services.AddHttpClient(name, (provider, client) =>
            {
                client.BaseAddress = address(provider.GetRequiredService<IOptions<SchedulingSettings>>().Value);
                client.Timeout = TimeSpan.FromSeconds(4);
                client.MaxResponseContentBufferSize = 256 * 1024;
            }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false });
        }
    }

    public static async Task MigrateSchedulingAsync(this WebApplication app)
    {
        await using var scope = app.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<SchedulingDb>().Database.MigrateAsync();
    }
}
