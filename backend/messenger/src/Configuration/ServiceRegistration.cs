using Confluent.Kafka;
using Messenger.Domain;
using Messenger.Http;
using Messenger.Messaging;
using Messenger.Storage;
using Microsoft.Extensions.Options;
using MongoDB.Driver;
using StackExchange.Redis;

namespace Messenger.Configuration;

internal static class ServiceRegistration
{
    internal static void AddMessenger(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddOptions<MessengerOptions>().Bind(configuration.GetSection("Messenger"))
            .Validate(o => !string.IsNullOrWhiteSpace(o.MongoUrl) && !string.IsNullOrWhiteSpace(o.Database),
                "Set Messenger MongoUrl and Database.")
            .Validate(o => !string.IsNullOrWhiteSpace(o.Redis), "Set Messenger Redis.")
            .Validate(o => !string.IsNullOrWhiteSpace(o.BootstrapServers) && !string.IsNullOrWhiteSpace(o.Topic)
                && !string.IsNullOrWhiteSpace(o.GroupId), "Set Messenger BootstrapServers, Topic and GroupId.")
            .Validate(o => Uri.TryCreate(o.SsoUrl, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https",
                "Set an absolute Messenger SsoUrl.")
            .ValidateOnStart();

        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<IMongoClient>(sp =>
        {
            var options = sp.GetRequiredService<IOptions<MessengerOptions>>().Value;
            var settings = MongoClientSettings.FromConnectionString(options.MongoUrl);
            settings.ServerSelectionTimeout = TimeSpan.FromSeconds(5);
            return new MongoClient(settings);
        });
        services.AddSingleton(sp => sp.GetRequiredService<IMongoClient>()
            .GetDatabase(sp.GetRequiredService<IOptions<MessengerOptions>>().Value.Database));
        services.AddSingleton<IConnectionMultiplexer>(sp =>
        {
            var options = ConfigurationOptions.Parse(sp.GetRequiredService<IOptions<MessengerOptions>>().Value.Redis);
            options.AbortOnConnectFail = false;
            return ConnectionMultiplexer.Connect(options);
        });
        services.AddSingleton<IMessengerStore, MongoMessengerStore>();
        services.AddHttpClient<SsoSession>((sp, client) =>
        {
            client.BaseAddress = new Uri(sp.GetRequiredService<IOptions<MessengerOptions>>().Value.SsoUrl);
            client.Timeout = TimeSpan.FromSeconds(5);
        }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { UseCookies = false, AllowAutoRedirect = false });
        services.AddSingleton<IAdminClient>(sp => new AdminClientBuilder(new AdminClientConfig
        {
            BootstrapServers = sp.GetRequiredService<IOptions<MessengerOptions>>().Value.BootstrapServers
        }).Build());
        services.AddSingleton<ConversationSignals>();
        services.AddHostedService<CommandWorker>();
    }
}
