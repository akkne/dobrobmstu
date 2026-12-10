using Integrations.Domain;

namespace Integrations.Application.Abstractions;

internal interface ICalendarDomainPort
{
    Task<IReadOnlyList<InternalCalendarEvent>> ListAsync(Guid owner, Guid targetConfigId, CancellationToken cancellationToken);

    Task<InternalCalendarEvent?> FindAsync(Guid owner, Guid targetConfigId, Guid eventId, CancellationToken cancellationToken);

    Task<InternalCalendarEvent> ApplyAsync(Guid owner, Guid targetConfigId, Guid eventId, long? expectedRevision,
        UnifiedCalendarEvent? value, Guid? originSyncConfigId, CancellationToken cancellationToken);
}
