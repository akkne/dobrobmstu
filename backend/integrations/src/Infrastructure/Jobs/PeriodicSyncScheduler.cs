using Integrations.Domain;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Integrations.Infrastructure.Jobs;

internal sealed class PeriodicSyncScheduler(IntegrationsDatabase database, SyncJobQueue queue,
    TimeProvider timeProvider)
{
    internal async Task ScheduleAsync(CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        var due = await (
            from state in database.IntegrationSyncStates
            join config in database.IntegrationSyncConfigs on state.SyncConfigId equals config.Id
            join connection in database.IntegrationConnections on config.ConnectionId equals connection.Id
            where config.IsEnabled && config.AutomaticSync && state.NextScheduledSyncAt <= now
                && connection.Status == ConnectionStatus.Connected
                && !database.IntegrationSyncJobs.Any(job => job.SyncConfigId == config.Id
                    && job.JobKind != JobKinds.Renew && JobStatuses.Active.Contains(job.Status))
            orderby state.NextScheduledSyncAt
            select config).AsNoTracking().Take(50).ToListAsync(cancellationToken);

        foreach (var config in due)
        {
            await queue.EnqueueAsync(config.OwnerAccountId, config.ConnectionId, config.Id, JobKinds.Scheduled, cancellationToken);
            try
            {
                await database.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateException exception) when (exception.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                database.ChangeTracker.Clear();
            }
        }
    }
}
