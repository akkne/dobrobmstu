using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Configuration;
using Integrations.Domain;
using Integrations.Infrastructure.Jobs;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Integrations.Infrastructure.Storage;

internal sealed class SyncConfigurationManager(IntegrationsDatabase database, ConnectionManager connections, ProviderRegistry providers,
    ProviderAvailability availability, SyncJobQueue queue, IOptions<IntegrationSettings> settings, TimeProvider timeProvider)
{
    internal async Task<SyncConfigurationResult> SaveAsync(Guid owner, Guid connectionId, Guid resourceId,
        SyncConfigurationInput input, CancellationToken cancellationToken)
    {
        if (input.InternalTargetKind is not (null or "personal_calendar")
            || input.InternalTargetId is not (null or "default")
            || input.AutoSyncIntervalMinutes is < 5 or > 1440 || !input.SuppressAttendeeNotifications)
        {
            throw Error(IntegrationErrorCategory.InvalidInput);
        }

        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        await LockConnectionAsync(owner, connectionId, cancellationToken);
        var connection = await connections.GetAsync(owner, connectionId, cancellationToken);
        if (connection.Status is not (ConnectionStatus.Connected or ConnectionStatus.Paused))
        {
            throw Error(IntegrationErrorCategory.Conflict);
        }

        var provider = providers.Find(connection.ProviderKey);
        if (provider is null || !availability.IsEnabled(provider))
        {
            throw Error(IntegrationErrorCategory.ProviderUnavailable);
        }
        var resource = await database.ExternalResources.AsNoTracking().SingleOrDefaultAsync(row => row.Id == resourceId
            && row.ConnectionId == connection.Id && !row.IsDeletedUpstream, cancellationToken)
            ?? throw Error(IntegrationErrorCategory.NotFound);
        if (resource.AccessRole == CalendarAccessRole.FreeBusy || (input.Direction != SyncDirection.ImportOnly
            && (provider is not ICalendarWriteProvider || !resource.SupportedCapabilities.Contains(nameof(ProviderCapability.CalendarWrite)))))
        {
            throw Error(IntegrationErrorCategory.PermissionDenied);
        }

        var now = timeProvider.GetUtcNow();
        var config = await database.IntegrationSyncConfigs.SingleOrDefaultAsync(row => row.OwnerAccountId == owner
            && row.ConnectionId == connection.Id && row.ExternalResourceId == resourceId, cancellationToken);
        if (config?.Version != input.ExpectedRevision)
        {
            throw Error(IntegrationErrorCategory.Conflict);
        }

        var initial = config is null;
        if (config is null)
        {
            if (await database.IntegrationSyncConfigs.CountAsync(row => row.ConnectionId == connection.Id, cancellationToken)
                >= settings.Value.CalendarLimit)
            {
                throw Error(IntegrationErrorCategory.Conflict);
            }
            config = new IntegrationSyncConfig
            {
                Id = Guid.NewGuid(),
                OwnerAccountId = owner,
                ConnectionId = connection.Id,
                ExternalResourceId = resourceId,
                InternalTargetKind = "personal_calendar",
                InternalTargetId = "default",
                CreatedAt = now
            };
            database.IntegrationSyncConfigs.Add(config);
        }

        var needsRefresh = initial || config.Direction != input.Direction || (!config.IsEnabled && input.IsEnabled);
        config.Direction = input.Direction;
        config.ConflictPolicy = input.ConflictPolicy;
        config.IsEnabled = input.IsEnabled;
        config.AutomaticSync = input.AutomaticSync;
        config.AutoSyncIntervalMinutes = input.AutoSyncIntervalMinutes;
        config.UpdatedAt = now;
        config.Version++;

        var state = initial ? new IntegrationSyncState { SyncConfigId = config.Id }
            : await database.IntegrationSyncStates.SingleAsync(row => row.SyncConfigId == config.Id, cancellationToken);
        if (initial)
        {
            database.IntegrationSyncStates.Add(state);
        }
        state.NextScheduledSyncAt = input.IsEnabled && input.AutomaticSync ? now.AddMinutes(input.AutoSyncIntervalMinutes) : null;

        IntegrationSyncJob? job = null;
        if (input.IsEnabled && needsRefresh && connection.Status == ConnectionStatus.Connected)
        {
            job = await queue.EnqueueAsync(owner, connection.Id, config.Id, initial ? JobKinds.Initial : JobKinds.Full, cancellationToken);
        }

        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return new SyncConfigurationResult(config, state, job?.Id);
    }

    internal async Task<IntegrationSyncJob> RequestAsync(Guid owner, Guid configId, bool full, string idempotencyKey,
        CancellationToken cancellationToken, Action<IntegrationSyncJob>? beforeSave = null)
    {
        var config = await database.IntegrationSyncConfigs.AsNoTracking().SingleOrDefaultAsync(row => row.Id == configId
            && row.OwnerAccountId == owner, cancellationToken) ?? throw Error(IntegrationErrorCategory.NotFound);
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        await LockConnectionAsync(owner, config.ConnectionId, cancellationToken);
        var jobKind = full ? JobKinds.Full : JobKinds.Manual;
        var existing = await database.IntegrationSyncJobs.AsNoTracking().SingleOrDefaultAsync(row =>
            row.OwnerAccountId == owner && row.IdempotencyKey == idempotencyKey, cancellationToken);
        if (existing is not null)
        {
            if (existing.SyncConfigId != configId || existing.JobKind != jobKind)
            {
                throw Error(IntegrationErrorCategory.IdempotencyConflict);
            }
            beforeSave?.Invoke(existing);
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return existing;
        }

        var connection = await connections.GetAsync(owner, config.ConnectionId, cancellationToken);
        if (!config.IsEnabled || connection.Status != ConnectionStatus.Connected)
        {
            throw Error(IntegrationErrorCategory.Conflict);
        }
        if (providers.Find(connection.ProviderKey) is not { } provider || !availability.IsEnabled(provider))
        {
            throw Error(IntegrationErrorCategory.ProviderUnavailable);
        }
        var limit = timeProvider.GetUtcNow().AddSeconds(-30);
        if (await database.IntegrationSyncJobs.AnyAsync(row => row.SyncConfigId == configId && row.IdempotencyKey != null
            && row.CreatedAt > limit, cancellationToken))
        {
            throw new IntegrationException(new(IntegrationErrorCategory.RateLimited, TimeSpan.FromSeconds(30)));
        }

        var job = await queue.EnqueueAsync(owner, connection.Id, config.Id, jobKind, cancellationToken, idempotencyKey);
        beforeSave?.Invoke(job);
        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return job;
    }

    private async Task LockConnectionAsync(Guid owner, Guid connectionId, CancellationToken cancellationToken)
    {
        var locked = await database.IntegrationConnections.Where(row => row.Id == connectionId && row.OwnerAccountId == owner)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.UpdatedAt, row => row.UpdatedAt), cancellationToken);
        if (locked != 1)
        {
            throw Error(IntegrationErrorCategory.NotFound);
        }
    }

    private static IntegrationException Error(IntegrationErrorCategory category) => new(new(category));
}
