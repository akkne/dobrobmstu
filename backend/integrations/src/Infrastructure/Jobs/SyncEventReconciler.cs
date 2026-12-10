using System.Text.Json;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Domain;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Infrastructure.Jobs;

internal sealed class SyncEventReconciler(IntegrationsDatabase database, ICalendarDomainPort domain,
    SyncWriteGuard guard, TimeProvider timeProvider, IntegrationOutbox outbox)
{
    internal async Task ApplyExternalAsync(SyncSession session, ExternalCalendarEvent external, Guid? snapshotId,
        CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        await guard.LockAsync(session, cancellationToken);
        var mapping = await database.ExternalEntityMappings.SingleOrDefaultAsync(row =>
            row.SyncConfigId == session.Config.Id && row.ExternalEntityId == external.Id, cancellationToken);
        if (mapping is null)
        {
            await ImportNewAsync(session, external, snapshotId, cancellationToken);
        }
        else
        {
            var local = await domain.FindAsync(session.Config.OwnerAccountId, session.Config.Id, mapping.InternalEntityId,
                cancellationToken);
            await ReconcileAsync(session, mapping, local, external, snapshotId, cancellationToken);
        }

        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        database.ChangeTracker.Clear();
    }

    internal async Task PushLocalAsync(SyncSession session, InternalCalendarEvent local, CancellationToken cancellationToken)
    {
        if (session.Writer is null || local.OriginSyncConfigId is { } origin && origin != session.Config.Id)
        {
            return;
        }

        var current = await database.ExternalEntityMappings.AsNoTracking().SingleOrDefaultAsync(row =>
            row.SyncConfigId == session.Config.Id && row.InternalEntityId == local.Id, cancellationToken);
        if (current is null)
        {
            if (local.Value is not null && local.OriginSyncConfigId is null)
            {
                await ExportNewAsync(session, local, cancellationToken);
            }
            return;
        }

        if (current.HasConflict || current.InternalRevision == local.Revision)
        {
            return;
        }

        var acknowledged = await session.Reader.GetEventAsync(session.Credentials, session.Calendar, current.ExternalEntityId,
            cancellationToken) ?? new ExternalCalendarEvent(current.ExternalEntityId, null, null, IsDeleted: true);
        await ApplyExternalAsync(session, acknowledged, null, cancellationToken);
    }

    private async Task ImportNewAsync(SyncSession session, ExternalCalendarEvent external, Guid? snapshotId,
        CancellationToken cancellationToken)
    {
        if (external.IsDeleted || external.Event is null)
        {
            return;
        }

        Validate(external);
        if (session.Writer is { } writer && Guid.TryParseExact(external.OperationId, "N", out var pendingId)
            && await domain.FindAsync(session.Config.OwnerAccountId, session.Config.Id, pendingId, cancellationToken) is { } pending
            && writer.CreateExternalId(session.Calendar, new(session.Config.Id, pendingId, pendingId)) == external.Id)
        {
            var recovered = new ExternalEntityMapping
            {
                Id = Guid.NewGuid(),
                SyncConfigId = session.Config.Id,
                OwnerAccountId = session.Config.OwnerAccountId,
                InternalEntityId = pendingId,
                LastWriteOperationId = pendingId,
                LastSeenSnapshotId = snapshotId
            };
            SetBase(recovered, pending, external, external.Event);
            // The local record may have changed since the previous write attempt.
            recovered.InternalRevision = CalendarDiff.Hash(external.Event) == CalendarDiff.Hash(pending.Value) ? pending.Revision : 0;
            database.ExternalEntityMappings.Add(recovered);
            return;
        }

        if (session.Config.Direction == SyncDirection.ExportOnly || !WithinImportWindow(session, external.Event))
        {
            return;
        }

        var eventId = Guid.NewGuid();
        var item = await domain.ApplyAsync(session.Config.OwnerAccountId, session.Config.Id, eventId, null,
            external.Event, session.Config.Id, cancellationToken);
        var mapping = new ExternalEntityMapping
        {
            Id = Guid.NewGuid(),
            SyncConfigId = session.Config.Id,
            OwnerAccountId = session.Config.OwnerAccountId,
            InternalEntityId = eventId,
            Imported = true,
            LastSeenSnapshotId = snapshotId
        };
        SetBase(mapping, item, external, external.Event);
        database.ExternalEntityMappings.Add(mapping);
    }

    private async Task ExportNewAsync(SyncSession session, InternalCalendarEvent local, CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        await guard.LockAsync(session, cancellationToken);

        var writer = session.Writer!;
        var options = new EventWriteOptions(session.Config.Id, local.Id, local.Id);
        var id = writer.CreateExternalId(session.Calendar, options);
        var result = await session.Reader.GetEventAsync(session.Credentials, session.Calendar, id, cancellationToken);
        var latest = await domain.FindAsync(session.Config.OwnerAccountId, session.Config.Id, local.Id, cancellationToken);
        if (latest?.Revision != local.Revision)
        {
            return;
        }

        if (result is null)
        {
            result = await writer.CreateEventAsync(session.Credentials, session.Calendar, local.Value!, options, cancellationToken);
        }
        else if (!string.Equals(result.OperationId, options.OperationId.ToString("N"), StringComparison.Ordinal))
        {
            throw new IntegrationException(new(IntegrationErrorCategory.Conflict));
        }

        Validate(result);
        var mapping = new ExternalEntityMapping
        {
            Id = Guid.NewGuid(),
            SyncConfigId = session.Config.Id,
            OwnerAccountId = session.Config.OwnerAccountId,
            InternalEntityId = local.Id,
            LastWriteOperationId = options.OperationId
        };
        SetBase(mapping, local, result, local.Value);
        database.ExternalEntityMappings.Add(mapping);
        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        database.ChangeTracker.Clear();
    }

    private async Task ReconcileAsync(SyncSession session, ExternalEntityMapping mapping, InternalCalendarEvent? local,
        ExternalCalendarEvent external, Guid? snapshotId, CancellationToken cancellationToken)
    {
        Validate(external);
        mapping.LastSeenSnapshotId = snapshotId ?? mapping.LastSeenSnapshotId;
        if (mapping.HasConflict)
        {
            return;
        }

        var common = mapping.LastSyncedSnapshotJson is null ? null
            : JsonSerializer.Deserialize<UnifiedCalendarEvent>(mapping.LastSyncedSnapshotJson);
        var outside = external.IsDeleted ? null : external.Event;
        if (!external.IsDeleted && external.ETag is not null && external.ETag == mapping.ExternalETag)
        {
            outside = common;
        }
        var decision = CalendarDiff.Decide(common, local?.Value, outside,
            session.Config.Direction, session.Config.ConflictPolicy);
        if (external.IsDeleted && !mapping.Imported && local?.Value is not null
            && decision.Action is SyncAction.Import or SyncAction.ImportWithBackup)
        {
            decision = new(SyncAction.Conflict, ConflictingFields: ["deletion"]);
        }

        var attemptsWrite = decision.Action is SyncAction.Export or SyncAction.ExportWithBackup or SyncAction.Merge;
        if (attemptsWrite && (session.Writer is null || !external.CanEdit || external.ETag is null))
        {
            decision = new(SyncAction.Conflict, ConflictingFields: ["permissions"]);
        }

        if (decision.Action is SyncAction.Conflict or SyncAction.ImportWithBackup or SyncAction.ExportWithBackup)
        {
            RecordConflict(session, mapping, local?.Value, external, decision);
        }
        if (decision.Action == SyncAction.Conflict)
        {
            mapping.HasConflict = true;
            return;
        }

        var chosen = decision.Action switch
        {
            SyncAction.Import or SyncAction.ImportWithBackup => external.IsDeleted ? null : external.Event,
            SyncAction.Merge => decision.Merged,
            _ => local?.Value
        };
        if (decision.Action is SyncAction.Export or SyncAction.ExportWithBackup or SyncAction.Merge)
        {
            var operation = Guid.NewGuid();
            var options = new EventWriteOptions(session.Config.Id, operation, mapping.InternalEntityId);
            if (chosen is null)
            {
                await session.Writer!.DeleteEventAsync(session.Credentials, session.Calendar, external, cancellationToken);
                external = external with { Event = null, IsDeleted = true };
            }
            else
            {
                external = await session.Writer!.UpdateEventAsync(session.Credentials, session.Calendar, external, chosen, options,
                    cancellationToken);
            }

            mapping.LastWriteOperationId = operation;
        }

        if (decision.Action is SyncAction.Import or SyncAction.ImportWithBackup or SyncAction.Merge)
        {
            local = await domain.ApplyAsync(session.Config.OwnerAccountId, session.Config.Id, mapping.InternalEntityId,
                local?.Revision, chosen, mapping.Imported ? session.Config.Id : null, cancellationToken);
        }
        SetBase(mapping, local, external, chosen);
    }

    private void SetBase(ExternalEntityMapping mapping, InternalCalendarEvent? local, ExternalCalendarEvent external,
        UnifiedCalendarEvent? common)
    {
        mapping.ExternalEntityId = external.Id;
        mapping.ExternalResourceHref = external.ResourceKey ?? mapping.ExternalResourceHref;
        mapping.ExternalETag = external.ETag;
        mapping.PreservedProviderRawData = external.ProviderData ?? mapping.PreservedProviderRawData;
        mapping.InternalRevision = local?.Revision ?? 0;
        mapping.LastSyncedCanonicalHash = CalendarDiff.Hash(common);
        mapping.LastSyncedSnapshotJson = Serialize(common);
        mapping.LastSyncedAt = timeProvider.GetUtcNow();
        mapping.TombstonedAt = common is null ? mapping.LastSyncedAt : null;
    }

    private void RecordConflict(SyncSession session, ExternalEntityMapping mapping, UnifiedCalendarEvent? local,
        ExternalCalendarEvent external, SyncDecision decision)
    {
        var conflict = new IntegrationConflict
        {
            Id = Guid.NewGuid(),
            SyncConfigId = mapping.SyncConfigId,
            MappingId = mapping.Id,
            OwnerAccountId = mapping.OwnerAccountId,
            Status = decision.Action == SyncAction.Conflict ? "pending_user" : "auto_resolved_with_backup",
            ConflictType = external.IsDeleted || local is null ? "delete_vs_update" : "concurrent_field_edit",
            AppliedPolicy = session.Config.ConflictPolicy,
            BaseSnapshotJson = mapping.LastSyncedSnapshotJson,
            InternalSnapshotJson = Serialize(local),
            ExternalSnapshotJson = Serialize(external.Event),
            ConflictingFields = decision.ConflictingFields ?? [],
            CreatedAt = timeProvider.GetUtcNow()
        };
        database.IntegrationConflicts.Add(conflict);
        outbox.Record(mapping.OwnerAccountId, "IntegrationConflictDetected", conflict.Id, 1, mapping.SyncConfigId,
            new { conflictId = conflict.Id, syncConfigId = mapping.SyncConfigId });
    }

    private bool WithinImportWindow(SyncSession session, UnifiedCalendarEvent value)
    {
        if (value.Recurrence is { Count: > 0 })
        {
            return true;
        }

        var now = timeProvider.GetUtcNow();
        var from = now.AddDays(-session.Config.SyncWindowPastDays);
        var to = now.AddDays(session.Config.SyncWindowFutureDays);
        if (value.Time.StartDateTime is { } start && value.Time.EndDateTime is { } end)
        {
            return start < to && end >= from;
        }

        if (TimeZoneInfo.TryFindSystemTimeZoneById(session.Calendar.TimeZone ?? "Europe/Moscow", out var zone))
        {
            from = TimeZoneInfo.ConvertTime(from, zone);
            to = TimeZoneInfo.ConvertTime(to, zone);
        }
        var firstDate = DateOnly.FromDateTime(from.DateTime);
        var lastDate = DateOnly.FromDateTime(to.DateTime);
        return value.Time.IsAllDay ? value.Time.StartDate <= lastDate && value.Time.EndDateExclusive > firstDate
            : value.Time.FloatingStart < to.DateTime && value.Time.FloatingEnd >= from.DateTime;
    }

    private static string? Serialize(UnifiedCalendarEvent? value) => value is null ? null : JsonSerializer.Serialize(value);

    private static void Validate(ExternalCalendarEvent external)
    {
        if (external.Id.Length is 0 or > 512 || external.ETag?.Length > 255
            || (!external.IsDeleted && (external.Event is null || !external.Event.Time.IsValid())))
        {
            throw new IntegrationException(new(IntegrationErrorCategory.InvalidProviderResponse));
        }
    }
}
