using Integrations.Application.Abstractions;
using Integrations.Domain;

namespace Integrations.Application;

public sealed class ConnectionManager(IConnectionStore connections, TimeProvider timeProvider)
{
    public Task<IReadOnlyList<IntegrationConnection>> ListAsync(Guid owner, CancellationToken cancellationToken) =>
        connections.ListAsync(owner, cancellationToken);

    public async Task<IntegrationConnection> GetAsync(Guid owner, Guid connectionId, CancellationToken cancellationToken) =>
        await connections.FindAsync(owner, connectionId, cancellationToken)
        ?? throw new IntegrationException(new(IntegrationErrorCategory.NotFound));

    public async Task<IntegrationConnection> TransitionAsync(Guid owner, Guid connectionId, ConnectionStatus next,
        CancellationToken cancellationToken)
    {
        var connection = await GetAsync(owner, connectionId, cancellationToken);
        var previous = connection.Status;
        if (!connection.TryTransition(next, timeProvider.GetUtcNow()))
        {
            throw new IntegrationException(new(IntegrationErrorCategory.Conflict));
        }

        if (previous != next)
        {
            await connections.SaveTransitionAsync(connection, owner, cancellationToken);
        }

        return connection;
    }
}
