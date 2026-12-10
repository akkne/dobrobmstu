namespace Integrations.Application.Abstractions;

public interface IOAuth2InteractiveProvider : IIntegrationProvider
{
    Uri BuildAuthorizationUrl(OAuthAuthorizationRequest request);
    Task<ProviderAuthorization> ExchangeCodeAsync(OAuthCodeExchangeRequest request, CancellationToken cancellationToken);
}
