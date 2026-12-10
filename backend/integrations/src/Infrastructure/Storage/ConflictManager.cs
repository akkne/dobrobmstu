using System.Text.Json;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Domain;
using Integrations.Infrastructure.Jobs;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Infrastructure.Storage;

internal sealed class ConflictManager(IntegrationsDatabase database, ICalendarDomainPort domain,
    SyncJobQueue queue, TimeProvider timeProvider)
{
    internal async Task<(string Status, Guid? JobId)> ResolveAsync(Guid owner, Guid id, string resolution,
        CancellationToken cancellationToken)
    {
        if (resolution is not ("keep_internal" or "accept_external" or "dismiss"))
        {
            throw Error(IntegrationErrorCategory.InvalidInput);
        }

        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        var conflict = await database.IntegrationConflicts.SingleOrDefaultAsync(row => row.Id == id && row.OwnerAccountId == owner,
            cancellationToken) ?? throw Error(IntegrationErrorCategory.NotFound);
        if (conflict.Status is not ("pending_user" or "auto_resolved_with_backup"))
        {
            return (conflict.Status, null);
        }

        var config = await database.IntegrationSyncConfigs.AsNoTracking().SingleAsync(row => row.Id == conflict.SyncConfigId
            && row.OwnerAccountId == owner, cancellationToken);
        var locked = await database.IntegrationConnections.Where(row => row.Id == config.ConnectionId && row.OwnerAccountId == owner
            && row.Status == ConnectionStatus.Connected)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.UpdatedAt, row => row.UpdatedAt), cancellationToken);
        if (locked != 1)
        {
            throw Error(IntegrationErrorCategory.Conflict);
        }
        var mapping = await database.ExternalEntityMappings.SingleOrDefaultAsync(row => row.Id == conflict.MappingId
            && row.SyncConfigId == config.Id && row.OwnerAccountId == owner, cancellationToken);
        if (mapping is null || resolution == "dismiss")
        {
            conflict.Status = "dismissed";
            conflict.ResolvedAt = timeProvider.GetUtcNow();
            await database.SaveChangesAsync(cancellationToken);
            await tx.CommitAsync(cancellationToken);
            return (conflict.Status, null);
        }

        var local = await domain.FindAsync(owner, config.Id, mapping.InternalEntityId, cancellationToken);
        var outside = Parse(conflict.ExternalSnapshotJson);
        var desired = resolution == "accept_external" ? outside : Parse(conflict.InternalSnapshotJson);
        if (resolution == "keep_internal" && (config.Direction == SyncDirection.ImportOnly || outside is null && desired is not null))
        {
            throw Error(IntegrationErrorCategory.Unsupported);
        }
        if (conflict.Status == "pending_user" && CalendarDiff.Hash(local?.Value) != CalendarDiff.Hash(Parse(conflict.InternalSnapshotJson)))
        {
            throw Error(IntegrationErrorCategory.Conflict);
        }

        var changed = await domain.ApplyAsync(owner, config.Id, mapping.InternalEntityId, local?.Revision, desired,
            local?.OriginSyncConfigId, cancellationToken);
        mapping.HasConflict = false;
        mapping.LastSyncedSnapshotJson = conflict.ExternalSnapshotJson;
        mapping.LastSyncedCanonicalHash = CalendarDiff.Hash(outside);
        mapping.TombstonedAt = desired is null && outside is null ? timeProvider.GetUtcNow() : null;
        mapping.InternalRevision = CalendarDiff.Hash(desired) == mapping.LastSyncedCanonicalHash ? changed.Revision : 0;
        conflict.Status = resolution == "accept_external" ? "resolved_external" : "resolved_internal";
        conflict.ResolvedAt = timeProvider.GetUtcNow();

        var job = await queue.EnqueueAsync(owner, config.ConnectionId, config.Id, JobKinds.Outbound, cancellationToken);
        await database.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);
        return (conflict.Status, job.Id);
    }

    private static UnifiedCalendarEvent? Parse(string? json) =>
        json is null ? null : JsonSerializer.Deserialize<UnifiedCalendarEvent>(json);

    private static IntegrationException Error(IntegrationErrorCategory category) => new(new(category));
}
