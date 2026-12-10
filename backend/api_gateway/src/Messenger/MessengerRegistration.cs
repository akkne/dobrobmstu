using ApiGateway.Configuration;
using Microsoft.Extensions.Options;

namespace ApiGateway.Messenger;

internal static class MessengerRegistration
{
    internal static void AddMessengerCommands(this WebApplicationBuilder builder)
    {
        var section = builder.Configuration.GetSection(MessengerOptions.Section);
        builder.Services.AddOptions<MessengerOptions>().Bind(section)
            .Validate(options => !options.Enabled || !string.IsNullOrWhiteSpace(options.BootstrapServers),
                "Messenger:BootstrapServers is required when Messenger is enabled.")
            .ValidateOnStart();

        if (!section.GetValue<bool>(nameof(MessengerOptions.Enabled))) return;
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ReverseProxy:Routes:portal-messenger:ClusterId"] = "messenger"
        });
        builder.Services.AddOptions<SsoDestination>("messenger")
            .Bind(builder.Configuration.GetSection("ReverseProxy:Clusters:messenger:Destinations:messenger"))
            .Validate(destination => destination.IsValid(), "Messenger destination must be an HTTP(S) origin.")
            .ValidateOnStart();
        builder.Services.AddHttpClient<MessengerSession>((services, client) =>
        {
            var destination = services.GetRequiredService<IOptions<SsoDestination>>().Value;
            client.BaseAddress = new Uri(destination.Address!);
            client.Timeout = TimeSpan.FromSeconds(5);
        }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler
        {
            UseCookies = false,
            AllowAutoRedirect = false
        });
        builder.Services.AddSingleton<ICommandPublisher, KafkaCommandPublisher>();
    }
}
