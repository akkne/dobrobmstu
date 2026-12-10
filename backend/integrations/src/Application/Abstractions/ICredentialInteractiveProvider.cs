namespace Integrations.Application.Abstractions;

public interface ICredentialInteractiveProvider : IIntegrationProvider
{
    Task<ProviderAuthorization> AuthenticateAndDiscoverAsync(
        InteractiveCredentialInput input, CancellationToken cancellationToken);
}
