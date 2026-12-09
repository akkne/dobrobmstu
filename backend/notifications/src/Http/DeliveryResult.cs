namespace Notifications.Http;

internal sealed record DeliveryResult(string Status, int RetryAfter = 0);
