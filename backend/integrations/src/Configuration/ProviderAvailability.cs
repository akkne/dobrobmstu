using Integrations.Application.Abstractions;

namespace Integrations.Configuration;

internal sealed class ProviderAvailability(IConfiguration configuration)
{
    internal bool IsEnabled(IIntegrationProvider provider) =>
        configuration.GetValue<bool>(provider.Descriptor.ProviderKey switch
        {
            "google_calendar" => "GOOGLE_CALENDAR_ENABLED",
            "apple_icloud" => "APPLE_CALDAV_ENABLED",
            var key => $"Integrations:Providers:{key}:Enabled"
        }) && (provider.Descriptor.ProviderKey != "google_calendar"
            || (!string.IsNullOrWhiteSpace(configuration["GOOGLE_OAUTH_CLIENT_ID"])
                && !string.IsNullOrWhiteSpace(configuration["GOOGLE_OAUTH_CLIENT_SECRET"])
                && Uri.TryCreate(configuration["INTEGRATIONS_PUBLIC_BASE_URL"], UriKind.Absolute, out var origin)
                && origin.UserInfo.Length == 0 && origin.PathAndQuery == "/" && origin.Fragment.Length == 0
                && (origin.Scheme == "https" || origin.Scheme == "http" && origin.IsLoopback)));
}
