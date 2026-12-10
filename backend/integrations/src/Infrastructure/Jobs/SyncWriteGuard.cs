using Integrations.Domain;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Infrastructure.Jobs;

internal sealed class SyncWriteGuard(IntegrationsDatabase database, TimeProvider timeProvider)
{
    internal async Task LockAsync(SyncSession session, CancellationToken cancellationToken)
    {
        var connection = await database.IntegrationConnections
            .Where(row => row.Id == session.Connection.Id && row.Status == ConnectionStatus.Connected)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.UpdatedAt, row => row.UpdatedAt), cancellationToken);
        var config = await database.IntegrationSyncConfigs
            .Where(row => row.Id == session.Config.Id && row.IsEnabled && row.Version == session.Config.Version)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.Version, row => row.Version), cancellationToken);
        var now = timeProvider.GetUtcNow();
        var ownsLease = await database.IntegrationSyncJobs.AnyAsync(row => row.Id == session.Job.Id
            && row.Status == JobStatuses.Running && row.LockedByWorker == session.Job.LockedByWorker
            && row.LockedUntil > now, cancellationToken);
        if (connection != 1 || config != 1 || !ownsLease)
        {
            throw new OperationCanceledException("Synchronization lease or configuration is inactive.");
        }
    }
}
