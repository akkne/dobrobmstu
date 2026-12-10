using System.Text.Json;
using Integrations.Application;
using Integrations.Domain;
using Integrations.Infrastructure.Jobs;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Infrastructure.Storage;

internal sealed class ConnectionControls(IntegrationsDatabase database, ConnectionManager connections, SyncJobQueue queue,
    TimeProvider timeProvider)
{
    internal async Task<IntegrationConnection> SetPausedAsync(Guid owner, Guid id, bool paused, CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var current = await connections.GetAsync(owner, id, cancellationToken);
        var target = paused ? ConnectionStatus.Paused : ConnectionStatus.Connected;
        if (current.Status != target && current.Status != (paused ? ConnectionStatus.Connected : ConnectionStatus.Paused))
        {
            throw Error(IntegrationErrorCategory.Conflict);
        }
        var connection = await connections.TransitionAsync(owner, id, target, cancellationToken);
        if (!paused)
        {
            var next = timeProvider.GetUtcNow();
            var active = database.IntegrationSyncConfigs.Where(row => row.ConnectionId == id && row.IsEnabled && row.AutomaticSync)
                .Select(row => row.Id);
            await database.IntegrationSyncStates.Where(row => active.Contains(row.SyncConfigId))
                .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.NextScheduledSyncAt, next), cancellationToken);
        }

        await transaction.CommitAsync(cancellationToken);
        return connection;
    }

    internal async Task<IntegrationSyncJob> DisconnectAsync(Guid owner, Guid id, string policy, CancellationToken cancellationToken)
    {
        if (policy is not ("keep_detached" or "purge_imported"))
        {
            throw Error(IntegrationErrorCategory.InvalidInput);
        }

        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var current = await connections.GetAsync(owner, id, cancellationToken);
        if (current.Status == ConnectionStatus.Disconnected)
        {
            return await database.IntegrationSyncJobs.AsNoTracking().Where(row => row.ConnectionId == id
                    && row.JobKind == JobKinds.Disconnect).OrderByDescending(row => row.CreatedAt).FirstOrDefaultAsync(cancellationToken)
                ?? throw Error(IntegrationErrorCategory.Conflict);
        }

        await connections.TransitionAsync(owner, id, ConnectionStatus.Disconnecting, cancellationToken);
        var now = timeProvider.GetUtcNow();
        await database.IntegrationSyncJobs.Where(row => row.ConnectionId == id && row.JobKind != JobKinds.Disconnect
                && JobStatuses.Active.Contains(row.Status))
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.Status, JobStatuses.Cancelled)
                .SetProperty(row => row.CompletedAt, now).SetProperty(row => row.LockedByWorker, (Guid?)null), cancellationToken);
        var job = await queue.EnqueueAsync(owner, id, null, JobKinds.Disconnect, cancellationToken);
        if (database.Entry(job).State == EntityState.Added)
        {
            job.PayloadJson = JsonSerializer.Serialize(new { dataPolicy = policy });
        }
        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return job;
    }

    internal async Task DeleteAsync(Guid owner, Guid id, CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var connection = await connections.GetAsync(owner, id, cancellationToken);
        if (connection.Status != ConnectionStatus.Disconnected)
        {
            throw Error(IntegrationErrorCategory.Conflict);
        }
        var ids = database.IntegrationSyncConfigs.Where(row => row.ConnectionId == id).Select(row => row.Id);
        await database.IntegrationCalendarEvents.Where(row => row.OwnerAccountId == owner
            && row.OriginSyncConfigId != null && ids.Contains(row.OriginSyncConfigId.Value)).ExecuteDeleteAsync(cancellationToken);
        await database.IntegrationAuditLogs.Where(row => row.OwnerAccountId == owner && row.ConnectionId == id)
            .ExecuteDeleteAsync(cancellationToken);
        database.IntegrationConnections.Remove(connection);
        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    private static IntegrationException Error(IntegrationErrorCategory category) => new(new(category));
}
