using SupportService.Domain;

namespace SupportService.Application;

internal interface IWorkStore
{
    Task<WorkPage> ListAsync(WorkFilter filter, CancellationToken ct);
    Task<WorkOverview> OverviewAsync(DateTimeOffset now, TimeSpan window, CancellationToken ct);
    Task<Ticket?> FindAsync(Guid id, Guid? owner, CancellationToken ct);
    Task<WorkEntry[]> HistoryAsync(Guid id, bool staff, int revision, CancellationToken ct);
    Task<WorkEntry?> FindCommandAsync(Guid id, Guid key, CancellationToken ct);
    Task<bool> SaveAsync(WorkEntry entry, CancellationToken ct);
}
