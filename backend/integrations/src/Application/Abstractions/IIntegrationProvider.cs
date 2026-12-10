namespace Integrations.Application.Abstractions;

public interface IIntegrationProvider
{
    ProviderDescriptor Descriptor { get; }
    ProviderCapabilities Capabilities { get; }

    Task<ProviderHealthResult> CheckHealthAsync(DecryptedCredentials credentials, CancellationToken cancellationToken);
}
