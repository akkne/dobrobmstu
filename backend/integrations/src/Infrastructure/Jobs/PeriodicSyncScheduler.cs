using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Configuration;
using Integrations.Domain;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Integrations.Infrastructure.Jobs;

internal sealed class PeriodicSyncScheduler(IntegrationsDatabase database, SyncJobQueue queue,
    TimeProvider timeProvider, ProviderRegistry providers, ProviderAvailability availability, IConfiguration configuration)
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

        await EnqueueAsync(due, JobKinds.Scheduled, cancellationToken);
        if (!Uri.TryCreate(configuration["INTEGRATIONS_PUBLIC_BASE_URL"], UriKind.Absolute, out var ingress)
            || ingress.Scheme != "https" || ingress.IsLoopback)
        {
            return;
        }

        var webhookProviders = providers.Providers.Where(provider => provider is IWebhookCapableProvider
            && availability.IsEnabled(provider)).Select(provider => provider.Descriptor.ProviderKey).ToArray();
        if (webhookProviders.Length == 0)
        {
            return;
        }
        var retriesAfter = now.AddHours(-1);
        var renewals = await (
            from config in database.IntegrationSyncConfigs
            join connection in database.IntegrationConnections on config.ConnectionId equals connection.Id
            join resource in database.ExternalResources on config.ExternalResourceId equals resource.Id
            where config.IsEnabled && config.AutomaticSync && config.Direction != SyncDirection.ExportOnly
                && connection.Status == ConnectionStatus.Connected && webhookProviders.Contains(connection.ProviderKey)
                && resource.SupportedCapabilities.Contains(nameof(ProviderCapability.WebhookPush))
                && !database.IntegrationWebhookSubscriptions.Any(row => row.SyncConfigId == config.Id
                    && row.Status == "active" && row.RenewAfterAt > now)
                && !database.IntegrationSyncJobs.Any(row => row.SyncConfigId == config.Id && row.JobKind == JobKinds.Renew
                    && (JobStatuses.Active.Contains(row.Status) || row.ErrorCode != null && row.CompletedAt > retriesAfter))
            orderby config.Id
            select config).AsNoTracking().Take(50).ToListAsync(cancellationToken);
        await EnqueueAsync(renewals, JobKinds.Renew, cancellationToken);
    }

    private async Task EnqueueAsync(IEnumerable<IntegrationSyncConfig> configs, string kind, CancellationToken cancellationToken)
    {
        foreach (var config in configs)
        {
            await queue.EnqueueAsync(config.OwnerAccountId, config.ConnectionId, config.Id, kind, cancellationToken);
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
