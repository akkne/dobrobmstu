using ApiGateway.Messenger;

namespace ApiGateway.Configuration;

internal static class GatewayConfiguration
{
    internal static void AddGateway(this WebApplicationBuilder builder)
    {
        builder.Services.AddOptions<SsoDestination>()
            .Bind(builder.Configuration.GetSection(SsoDestination.Section))
            .Validate(destination => destination.IsValid(), "GATEWAY_SSO_URL must be an HTTP(S) origin.")
            .ValidateOnStart();
        builder.Services.AddOptions<SsoDestination>("assistant")
            .Bind(builder.Configuration.GetSection("ReverseProxy:Clusters:assistant:Destinations:assistant"))
            .Validate(destination => destination.IsValid(), "GATEWAY_AI_URL must be an HTTP(S) origin.")
            .ValidateOnStart();
        builder.AddMessengerCommands();
        builder.Services.AddReverseProxy().LoadFromConfig(builder.Configuration.GetRequiredSection("ReverseProxy"));
    }
}
