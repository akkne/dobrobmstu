namespace Integrations.Infrastructure.Jobs;

internal static class JobKinds
{
    internal const string Initial = "initial_sync";
    internal const string Manual = "manual_sync";
    internal const string Scheduled = "scheduled_sync";
    internal const string Webhook = "webhook_sync";
    internal const string Full = "full_resync";
    internal const string Outbound = "outbound_push";
    internal const string Disconnect = "disconnect_cleanup";
    internal const string Discover = "discover";
    internal const string Renew = "webhook_renewal";
}
