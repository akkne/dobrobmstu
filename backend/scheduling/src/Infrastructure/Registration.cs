using Confluent.Kafka;
using Microsoft.EntityFrameworkCore;
using Scheduling.Application;
using StackExchange.Redis;

namespace Scheduling.Infrastructure;

public static class Registration
{
    public static void AddScheduling(this WebApplicationBuilder builder)
    {
        var config = builder.Configuration;
        var services = builder.Services;
        services.AddDbContext<SchedulingDb>(options => options.UseNpgsql(config.GetConnectionString("Database") ??
            throw new InvalidOperationException("Set ConnectionStrings__Database.")));
        services.Configure<RouteHandlerOptions>(o => o.ThrowOnBadRequest = true);
        services.AddHttpContextAccessor();
        Owner("sso", "Sso:BaseUrl");
        Owner("directory", "Directory:BaseUrl");
        services.AddScoped<IOwners, Owners>();
        services.AddScoped<ICommands, CommandStore>();
        services.AddScoped<Placements>();
        services.AddScoped<EventWriter>();
        services.AddScoped<LessonCommands>();
        services.AddScoped<RequestCommands>();
        services.AddScoped<ScheduleReads>();
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<IConnectionMultiplexer>(_ =>
        {
            var options = ConfigurationOptions.Parse(config["Redis:ConnectionString"]!);
            options.AbortOnConnectFail = false;
            options.ConnectRetry = 0;
            options.ConnectTimeout = 400;
            options.AsyncTimeout = 400;
            options.BacklogPolicy = BacklogPolicy.FailFast;
            return ConnectionMultiplexer.Connect(options);
        });
        services.AddSingleton<ScheduleCache>();
        services.AddSingleton<IProducer<string, string>>(_ => new ProducerBuilder<string, string>(new ProducerConfig
        {
            BootstrapServers = config["Kafka:BootstrapServers"],
            EnableIdempotence = true,
            Acks = Acks.All,
            MessageTimeoutMs = 5000
        }).Build());
        services.AddSingleton<IEventTransport, KafkaTransport>();
        services.AddScoped<OutboxDispatcher>();
        services.AddHostedService<KafkaPublisher>();

        void Owner(string name, string setting)
        {
            services.AddHttpClient(name, client =>
            {
                var uri = new Uri(config[setting]!, UriKind.Absolute);
                if (uri.Scheme is not ("http" or "https") || uri.UserInfo.Length != 0 || uri.PathAndQuery != "/" || uri.Fragment.Length != 0)
                    throw new InvalidOperationException($"Configure an HTTP(S) origin in {setting}.");
                client.BaseAddress = uri;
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
