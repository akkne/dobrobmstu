namespace Notifications.Domain;

internal sealed record DeliveryResult(Guid Id, Guid Attempt, string Status, int RetryAfter = 0)
{
    public bool IsValid() => Id != Guid.Empty && Attempt != Guid.Empty &&
        Status is "sent" or "unlinked" or "rejected" or "retry" or "obsolete";
}
