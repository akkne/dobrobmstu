using System.Text.Json;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Configuration;
using Integrations.Domain;
using Integrations.Infrastructure.Security;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Infrastructure.Jobs;

internal sealed class SynchronizationEngine(IntegrationsDatabase database, ProviderRegistry providers,
    ProviderAvailability availability, CredentialManager credentials, ICalendarDomainPort domain,
    SyncEventReconciler reconciler, SyncWriteGuard guard, TimeProvider timeProvider)
{
    internal async Task RunAsync(IntegrationSyncJob job, CancellationToken cancellationToken)
    {
        var session = await OpenAsync(job, cancellationToken);
        var state = await database.IntegrationSyncStates.AsNoTracking().SingleAsync(row => row.SyncConfigId == session.Config.Id,
            cancellationToken);
        var incremental = session.Reader as ICalendarIncrementalSyncProvider;
        var checkpoint = state.PaginationCheckpointJson is { } json ? JsonSerializer.Deserialize<SyncCheckpoint>(json) : null;
        if (checkpoint?.JobId != job.Id)
        {
            checkpoint = new SyncCheckpoint(job.Id, job.JobKind == JobKinds.Full || state.SyncToken is null || incremental is null,
                null, null, false);
        }

        try
        {
            checkpoint = await ReadPagesAsync(session, incremental, state.SyncToken, checkpoint, cancellationToken);
        }
        catch (IntegrationException exception) when (exception.Error.Category == IntegrationErrorCategory.CursorExpired && !checkpoint.Full)
        {
            checkpoint = await ReadPagesAsync(session, incremental, null, new SyncCheckpoint(job.Id, true, null, null, false),
                cancellationToken);
        }

        if (checkpoint.Full)
        {
            await ReconcileMissingAsync(session, cancellationToken);
        }

        if (session.Writer is not null)
        {
            var local = await domain.ListAsync(job.OwnerAccountId, session.Config.Id, cancellationToken);
            foreach (var item in local)
            {
                await reconciler.PushLocalAsync(session, item, cancellationToken);
            }
        }

        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        await guard.LockAsync(session, cancellationToken);
        var now = timeProvider.GetUtcNow();
        await database.IntegrationSyncStates.Where(row => row.SyncConfigId == session.Config.Id).ExecuteUpdateAsync(setters =>
            setters.SetProperty(row => row.SyncToken, checkpoint.FinalCursor)
                .SetProperty(row => row.PaginationCheckpointJson, (string?)null)
                .SetProperty(row => row.LastSuccessAt, now)
                .SetProperty(row => row.LastAttemptAt, now)
                .SetProperty(row => row.ConsecutiveFailures, 0)
                .SetProperty(row => row.NextScheduledSyncAt, now.AddMinutes(session.Config.AutoSyncIntervalMinutes)), cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    private async Task<SyncSession> OpenAsync(IntegrationSyncJob job, CancellationToken cancellationToken)
    {
        var connection = await database.IntegrationConnections.AsNoTracking().SingleOrDefaultAsync(row =>
            row.Id == job.ConnectionId && row.OwnerAccountId == job.OwnerAccountId, cancellationToken);
        var config = await database.IntegrationSyncConfigs.AsNoTracking().SingleOrDefaultAsync(row =>
            row.Id == job.SyncConfigId && row.ConnectionId == job.ConnectionId && row.OwnerAccountId == job.OwnerAccountId,
            cancellationToken);
        if (connection?.Status != ConnectionStatus.Connected || config?.IsEnabled != true)
        {
            throw new OperationCanceledException("Synchronization is disabled.");
        }

        var provider = providers.Find(connection.ProviderKey);
        if (provider is not ICalendarReadProvider reader || !availability.IsEnabled(provider))
        {
            throw Error(IntegrationErrorCategory.ProviderUnavailable);
        }

        var resource = await database.ExternalResources.AsNoTracking().SingleAsync(row => row.Id == config.ExternalResourceId,
            cancellationToken);
        if (resource.IsDeletedUpstream)
        {
            throw Error(IntegrationErrorCategory.NotFound);
        }
        if (resource.AccessRole == CalendarAccessRole.FreeBusy)
        {
            throw Error(IntegrationErrorCategory.PermissionDenied);
        }

        var writer = config.Direction == SyncDirection.ImportOnly ? null : provider as ICalendarWriteProvider;
        if (config.Direction != SyncDirection.ImportOnly
            && (writer is null || resource.AccessRole is not (CalendarAccessRole.Writer or CalendarAccessRole.Owner)
                || !resource.SupportedCapabilities.Contains(nameof(ProviderCapability.CalendarWrite))))
        {
            throw Error(IntegrationErrorCategory.PermissionDenied);
        }

        var calendar = new ExternalCalendar(resource.ExternalResourceId, resource.DisplayName, resource.AccessRole,
            resource.TimeZone, resource.IsPrimary, resource.SupportedCapabilities.Select(Enum.Parse<ProviderCapability>).ToHashSet());
        var decrypted = await credentials.GetAsync(connection, provider, cancellationToken);
        return new SyncSession(job, connection, config, calendar, decrypted, reader, writer);
    }

    private async Task<SyncCheckpoint> ReadPagesAsync(SyncSession session, ICalendarIncrementalSyncProvider? incremental,
        string? since, SyncCheckpoint checkpoint, CancellationToken cancellationToken)
    {
        while (!checkpoint.Complete)
        {
            var page = checkpoint.Full
                ? await session.Reader.ListEventsAsync(session.Credentials, session.Calendar, checkpoint.PageToken, cancellationToken)
                : await incremental!.SyncIncrementalAsync(session.Credentials, session.Calendar, since!, checkpoint.PageToken, cancellationToken);

            foreach (var external in page.Items)
            {
                await reconciler.ApplyExternalAsync(session, external, checkpoint.Full ? session.Job.Id : null, cancellationToken);
            }
            if (page.ReconciledResourceKeys is { Count: > 0 } resourceKeys)
            {
                await ReconcileResourceAsync(session, resourceKeys, page.Items, cancellationToken);
            }

            if (page.NextPageToken is not null && page.NextPageToken == checkpoint.PageToken)
            {
                throw Error(IntegrationErrorCategory.InvalidProviderResponse);
            }

            checkpoint = checkpoint with
            {
                PageToken = page.NextPageToken,
                FinalCursor = page.NextCursor,
                Complete = page.NextPageToken is null
            };
            await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
            await guard.LockAsync(session, cancellationToken);
            await database.IntegrationSyncStates.Where(row => row.SyncConfigId == session.Config.Id)
                .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.PaginationCheckpointJson, JsonSerializer.Serialize(checkpoint)),
                    cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        return checkpoint;
    }

    private async Task ReconcileResourceAsync(SyncSession session, IReadOnlyList<string> resourceKeys,
        IReadOnlyList<ExternalCalendarEvent> current, CancellationToken cancellationToken)
    {
        var seen = current.Select(item => item.Id).ToHashSet(StringComparer.Ordinal);
        var known = await database.ExternalEntityMappings.AsNoTracking().Where(row => row.SyncConfigId == session.Config.Id
                && row.ExternalResourceHref != null && resourceKeys.Contains(row.ExternalResourceHref)
                && row.TombstonedAt == null && !row.HasConflict)
            .Select(row => row.ExternalEntityId).ToListAsync(cancellationToken);
        foreach (var missing in known.Where(id => !seen.Contains(id)))
        {
            await reconciler.ApplyExternalAsync(session, new ExternalCalendarEvent(missing, null, null, IsDeleted: true),
                null, cancellationToken);
        }
    }

    private async Task ReconcileMissingAsync(SyncSession session, CancellationToken cancellationToken)
    {
        var removed = await database.ExternalEntityMappings.AsNoTracking()
            .Where(row => row.SyncConfigId == session.Config.Id && row.TombstonedAt == null && !row.HasConflict
                && row.LastSeenSnapshotId != session.Job.Id)
            .Select(row => row.ExternalEntityId).ToListAsync(cancellationToken);
        foreach (var externalId in removed)
        {
            // Absence from a full snapshot is only a deletion after confirming the individual event.
            var latest = await session.Reader.GetEventAsync(session.Credentials, session.Calendar, externalId, cancellationToken);
            await reconciler.ApplyExternalAsync(session,
                latest ?? new ExternalCalendarEvent(externalId, null, null, IsDeleted: true), session.Job.Id, cancellationToken);
        }
    }

    private static IntegrationException Error(IntegrationErrorCategory error) => new(new(error));
}
