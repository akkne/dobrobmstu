namespace Integrations.Application.Abstractions;

public interface IRefreshableCredentialProvider : IIntegrationProvider
{
    Task<DecryptedCredentials> RefreshAsync(DecryptedCredentials credentials, CancellationToken cancellationToken);
}
