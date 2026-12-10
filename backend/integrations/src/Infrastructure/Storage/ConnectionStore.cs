using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Domain;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Infrastructure.Storage;

internal sealed class ConnectionStore(IntegrationsDatabase database) : IConnectionStore
{
    public Task<IntegrationConnection?> FindAsync(Guid ownerAccountId, Guid connectionId, CancellationToken cancellationToken) =>
        database.IntegrationConnections.SingleOrDefaultAsync(connection =>
            connection.Id == connectionId && connection.OwnerAccountId == ownerAccountId, cancellationToken);

    public async Task<IReadOnlyList<IntegrationConnection>> ListAsync(Guid ownerAccountId, CancellationToken cancellationToken) =>
        await database.IntegrationConnections.AsNoTracking().Where(connection => connection.OwnerAccountId == ownerAccountId)
            .OrderBy(connection => connection.CreatedAt).ThenBy(connection => connection.Id).ToListAsync(cancellationToken);

    public async Task SaveTransitionAsync(IntegrationConnection connection, Guid actor, CancellationToken cancellationToken)
    {
        database.IntegrationAuditLogs.Add(new()
        {
            Id = Guid.NewGuid(),
            ConnectionId = connection.Id,
            OwnerAccountId = connection.OwnerAccountId,
            ActorAccountId = actor,
            Action = "connection." + System.Text.Json.JsonNamingPolicy.SnakeCaseLower.ConvertName(connection.Status.ToString()),
            Outcome = "success",
            OccurredAt = connection.UpdatedAt
        });

        try
        {
            await database.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new IntegrationException(new(IntegrationErrorCategory.Conflict));
        }
    }
}
