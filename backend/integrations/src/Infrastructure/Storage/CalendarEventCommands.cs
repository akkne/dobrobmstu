using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Domain;
using Integrations.Infrastructure.Jobs;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Infrastructure.Storage;

internal sealed class CalendarEventCommands(IntegrationsDatabase database, ICalendarDomainPort domain, SyncJobQueue queue,
    IntegrationOutbox outbox)
{
    internal async Task<InternalCalendarEvent> ApplyAsync(Guid owner, Guid target, Guid id, long? revision, UnifiedCalendarEvent? value,
        CancellationToken cancellationToken)
    {
        if (value is not null && (string.IsNullOrWhiteSpace(value.Title) || value.Title.Length > 255 || value.Description?.Length > 4096
            || value.Location?.Length > 512 || value.Time is null || !value.Time.IsValid() || value.Recurrence?.Count > 128))
        {
            throw new IntegrationException(new(IntegrationErrorCategory.InvalidInput));
        }

        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var config = await database.IntegrationSyncConfigs.AsNoTracking().SingleOrDefaultAsync(row => row.Id == target
            && row.OwnerAccountId == owner, cancellationToken)
            ?? throw new IntegrationException(new(IntegrationErrorCategory.NotFound));
        var active = await database.IntegrationConnections.Where(row => row.Id == config.ConnectionId && row.OwnerAccountId == owner
                && row.Status == ConnectionStatus.Connected)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.UpdatedAt, row => row.UpdatedAt), cancellationToken);
        if (active == 0 || !config.IsEnabled || config.Direction == SyncDirection.ImportOnly)
        {
            throw new IntegrationException(new(IntegrationErrorCategory.Conflict));
        }

        var current = await domain.FindAsync(owner, target, id, cancellationToken);
        if (revision is not null && current is null)
        {
            throw new IntegrationException(new(IntegrationErrorCategory.NotFound));
        }
        var saved = await domain.ApplyAsync(owner, target, id, revision, value, current?.OriginSyncConfigId, cancellationToken);
        outbox.Record(owner, value is null ? "IntegrationCalendarEventDeleted" : "IntegrationCalendarEventChanged",
            saved.Id, saved.Revision, null, new { syncConfigId = target });
        if (config.AutomaticSync)
        {
            await queue.EnqueueAsync(owner, config.ConnectionId, target, JobKinds.Outbound, cancellationToken);
        }
        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return saved;
    }
}
