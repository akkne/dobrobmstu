using System.Data;
using System.Security.Cryptography;
using AiContext.Library;
using AiContext.Storage;
using Microsoft.EntityFrameworkCore;

namespace AiContext.Events;

public sealed class EventSink(ContextDb db, TimeProvider clock, RejectionArchive archive) : IEventSink
{
    public async Task StoreAsync(Delivery delivery, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var now = clock.GetUtcNow();
        var reason = EventReader.Read(delivery, out var item, now);
        if (item != null)
        {
            var known = await db.History.FindAsync([item.EventId], ct);
            if (known != null)
            {
                // Projected fields can evolve across releases. Deduplicate using immutable envelope identity.
                if (known.Source != item.Source || known.EntityType != item.EntityType || known.EntityId != item.EntityId ||
                    known.EntityVersion != item.EntityVersion || known.Type != item.Type || known.OccurredAt != item.OccurredAt ||
                    item.Source == LibraryCatalog.Source && !LibraryEvents.SameFacts(known.Facts, item.Facts))
                    reason = "event_id_conflict";
            }
            else if (await db.History.AnyAsync(x => x.Source == item.Source && x.EntityType == item.EntityType &&
                         x.EntityId == item.EntityId && x.EntityVersion == item.EntityVersion, ct)) reason = "version_conflict";
            else if (item.Source == LibraryCatalog.Source)
            {
                reason = await LibraryEvents.ApplyAsync(db, item, now, ct);
                if (reason == null) RecordHistory(delivery, item);
            }
            else
            {
                RecordHistory(delivery, item);
                await ApplyAsync(item, ct);
            }
        }
        var rejected = await db.Rejected.FindAsync([delivery.Topic, delivery.Partition, delivery.Offset], ct);
        if (reason != null && rejected == null)
        {
            db.Rejected.Add(new RejectedDelivery
            {
                Topic = delivery.Topic,
                Partition = delivery.Partition,
                Offset = delivery.Offset,
                EventId = item?.EventId,
                Reason = reason,
                Sha256 = Convert.ToHexString(SHA256.HashData(delivery.Value ?? [])),
                Archive = archive.Seal(delivery)
            });
        }
        else if (rejected != null)
        {
            if (reason == null) rejected.ResolvedAt ??= clock.GetUtcNow();
            else
            {
                rejected.Reason = reason;
                rejected.Archive ??= archive.Seal(delivery);
            }
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    private void RecordHistory(Delivery delivery, PortalEvent e)
    {
        db.History.Add(new HistoryEntry
        {
            EventId = e.EventId,
            Source = e.Source,
            EntityType = e.EntityType,
            EntityId = e.EntityId,
            EntityVersion = e.EntityVersion,
            Type = e.Type,
            OccurredAt = e.OccurredAt,
            Facts = e.Facts,
            Topic = delivery.Topic,
            Partition = delivery.Partition,
            Offset = delivery.Offset
        });
    }

    private async Task ApplyAsync(PortalEvent e, CancellationToken ct)
    {
        object[] key = [e.Source, e.EntityType, e.EntityId];
        var latest = await db.Projections.FindAsync(key, ct);
        if (latest == null)
        {
            latest = new() { Source = e.Source, EntityType = e.EntityType, EntityId = e.EntityId, Facts = "{}" };
            db.Projections.Add(latest);
        }
        if (latest.EntityVersion > e.EntityVersion)
        {
            latest.MissingVersions--;
            return;
        }
        latest.MissingVersions += e.EntityVersion - latest.EntityVersion - 1;
        latest.EntityVersion = e.EntityVersion;
        latest.LatestEventId = e.EventId;
        latest.Suppressed = e.Type.EndsWith("Deleted", StringComparison.Ordinal) || e.Type.EndsWith("Removed", StringComparison.Ordinal)
            || e.Type.EndsWith("Revoked", StringComparison.Ordinal);
        latest.Facts = latest.Suppressed ? "{}" : e.Facts;
        var job = await db.IndexJobs.FindAsync(key, ct);
        if (job == null)
        {
            job = new() { Source = e.Source, EntityType = e.EntityType, EntityId = e.EntityId, QueuedAt = clock.GetUtcNow() };
            db.IndexJobs.Add(job);
        }
        job.EntityVersion = e.EntityVersion;
        job.Attempts = 0;
        job.AvailableAt = clock.GetUtcNow();
    }
}
