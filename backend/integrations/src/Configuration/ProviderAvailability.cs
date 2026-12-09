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
        });
}
