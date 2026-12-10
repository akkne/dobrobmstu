namespace Integrations.Application.Abstractions;

public sealed record ProviderHealthResult(IntegrationError? Error = null)
{
    public bool IsHealthy => Error is null;
}
