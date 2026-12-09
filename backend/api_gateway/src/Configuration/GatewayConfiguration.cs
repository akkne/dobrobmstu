namespace ApiGateway.Configuration;

internal static class GatewayConfiguration
{
    internal static void AddGateway(this WebApplicationBuilder builder)
    {
        builder.Services.AddOptions<SsoDestination>()
            .Bind(builder.Configuration.GetSection(SsoDestination.Section))
            .Validate(destination => destination.IsValid(), "GATEWAY_SSO_URL must be an HTTP(S) origin.")
            .ValidateOnStart();
        builder.Services.AddReverseProxy().LoadFromConfig(builder.Configuration.GetRequiredSection("ReverseProxy"));
    }
}
