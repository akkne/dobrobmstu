namespace Notifications.Application;

internal static class DeliveryOutcomes
{
    internal static bool IsFailed(string state) => state is "rejected" or "unlinked" or "expired";
}
