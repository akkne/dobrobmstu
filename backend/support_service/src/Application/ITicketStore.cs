using SupportService.Domain;

namespace SupportService.Application;

internal interface ITicketStore
{
    Task<Ticket?> FindAsync(Guid id, Guid ownerId, CancellationToken ct);
    Task<Ticket?> FindCommandAsync(Guid? ownerId, Guid commandId, CancellationToken ct);
    Task<TicketPage> ListAsync(Guid? ownerId, long cursor, int limit, CancellationToken ct);
    Task<bool> InsertAsync(Ticket ticket, OutboxMessage request, CancellationToken ct);
    Task<bool> SaveAsync(OutboxMessage? message, CancellationToken ct);
}
