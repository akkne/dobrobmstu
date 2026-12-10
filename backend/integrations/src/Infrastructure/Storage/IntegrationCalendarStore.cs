using System.Text.Json;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Domain;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Infrastructure.Storage;

internal sealed class IntegrationCalendarStore(IntegrationsDatabase database, TimeProvider timeProvider) : ICalendarDomainPort
{
    public async Task<IReadOnlyList<InternalCalendarEvent>> ListAsync(Guid owner, Guid targetConfigId,
        CancellationToken cancellationToken)
    {
        var rows = await Owned(owner, targetConfigId).AsNoTracking().ToListAsync(cancellationToken);
        return rows.Select(Map).ToArray();
    }

    public async Task<InternalCalendarEvent?> FindAsync(Guid owner, Guid targetConfigId, Guid eventId,
        CancellationToken cancellationToken)
    {
        var row = await Owned(owner, targetConfigId).AsNoTracking().SingleOrDefaultAsync(row => row.Id == eventId, cancellationToken);
        return row is null ? null : Map(row);
    }

    public async Task<InternalCalendarEvent> ApplyAsync(Guid owner, Guid targetConfigId, Guid eventId, long? expectedRevision,
        UnifiedCalendarEvent? value, Guid? originSyncConfigId, CancellationToken cancellationToken)
    {
        var row = await Owned(owner, targetConfigId).SingleOrDefaultAsync(row => row.Id == eventId, cancellationToken);
        if (row?.Revision != expectedRevision)
        {
            throw new IntegrationException(new(IntegrationErrorCategory.Conflict));
        }

        if (row is null)
        {
            row = new IntegrationCalendarEvent
            {
                Id = eventId,
                OwnerAccountId = owner,
                TargetSyncConfigId = targetConfigId,
                OriginSyncConfigId = originSyncConfigId
            };
            database.IntegrationCalendarEvents.Add(row);
        }

        row.Revision++;
        row.EventJson = value is null ? null : JsonSerializer.Serialize(value);
        row.ChangedAt = timeProvider.GetUtcNow();
        return Map(row);
    }

    private IQueryable<IntegrationCalendarEvent> Owned(Guid owner, Guid configId) =>
        database.IntegrationCalendarEvents.Where(row => row.OwnerAccountId == owner && row.TargetSyncConfigId == configId);

    private static InternalCalendarEvent Map(IntegrationCalendarEvent row) =>
        new(row.Id, row.Revision, row.EventJson is null ? null : JsonSerializer.Deserialize<UnifiedCalendarEvent>(row.EventJson),
            row.OriginSyncConfigId);
}
