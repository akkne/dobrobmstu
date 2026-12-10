namespace Integrations.Application.Abstractions;

public interface IRevocableCredentialProvider : IIntegrationProvider
{
    Task RevokeAsync(DecryptedCredentials credentials, CancellationToken cancellationToken);
}
