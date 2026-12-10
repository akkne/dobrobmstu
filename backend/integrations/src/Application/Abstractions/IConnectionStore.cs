using Integrations.Domain;

namespace Integrations.Application.Abstractions;

public interface IConnectionStore
{
    Task<IntegrationConnection?> FindAsync(Guid ownerAccountId, Guid connectionId, CancellationToken cancellationToken);

    Task<IReadOnlyList<IntegrationConnection>> ListAsync(Guid ownerAccountId, CancellationToken cancellationToken);

    Task SaveTransitionAsync(IntegrationConnection connection, Guid actor, CancellationToken cancellationToken);
}
