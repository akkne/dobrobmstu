namespace Integrations.Application;

public sealed record IntegrationError(IntegrationErrorCategory Category, TimeSpan? RetryAfter = null)
{
    public bool IsRetryable => Category is IntegrationErrorCategory.RateLimited
        or IntegrationErrorCategory.Transient or IntegrationErrorCategory.ProviderUnavailable;
}
