using System.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using SupportService.Application;
using SupportService.Domain;

namespace SupportService.Infrastructure;

internal sealed class WorkStore(SupportDb db) : IWorkStore
{
    private IQueryable<Ticket> Kept => db.Tickets.Where(x => x.Status == SupportRules.Kept);

    public Task<Ticket?> FindAsync(Guid id, Guid? owner, CancellationToken ct) =>
        Kept.SingleOrDefaultAsync(x => x.Id == id && (!owner.HasValue || x.OwnerId == owner), ct);

    public Task<WorkEntry[]> HistoryAsync(Guid id, bool staff, int revision, CancellationToken ct) =>
        db.WorkEntries.AsNoTracking().Where(x => x.TicketId == id && x.Revision < revision && (staff || x.IsPublic))
            .OrderByDescending(x => x.Revision).Take(101).ToArrayAsync(ct);

    public Task<WorkEntry?> FindCommandAsync(Guid id, Guid key, CancellationToken ct) =>
        db.WorkEntries.AsNoTracking().SingleOrDefaultAsync(x => x.TicketId == id && x.CommandId == key, ct);

    public async Task<WorkPage> ListAsync(WorkFilter filter, CancellationToken ct)
    {
        await using var read = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var query = Kept.AsNoTracking();
        var open = Open(query);
        var replyCutoff = filter.Now.AddHours(-WorkRules.ReplyHours);
        var resolutionCutoff = filter.Now.AddHours(-WorkRules.ResolutionHours);
        query = filter.View switch
        {
            "open" => open,
            "attention" => open.Where(x => x.WorkStatus != WorkRules.Waiting || x.FirstReplyAt == null ||
                (x.DecidedAt ?? x.CreatedAt) < resolutionCutoff),
            "mine" => open.Where(x => x.AssigneeId == filter.ActorId),
            "unassigned" => open.Where(x => x.AssigneeId == null),
            "overdue" => Overdue(open, replyCutoff, resolutionCutoff),
            "access" => open.Where(x => x.OwnerId == null),
            "awaiting_reply" => open.Where(x => x.FirstReplyAt == null),
            _ => query
        };
        if (filter.Service is not null) query = query.Where(x => x.Service == filter.Service);
        if (filter.Status is not null) query = query.Where(x => x.WorkStatus == filter.Status);
        if (filter.Priority is not null) query = query.Where(x => x.Priority == filter.Priority);
        if (filter.From is not null) query = query.Where(x => (x.DecidedAt ?? x.CreatedAt) >= filter.From);
        if (filter.To is not null) query = query.Where(x => (x.DecidedAt ?? x.CreatedAt) < filter.To);
        if (!string.IsNullOrEmpty(filter.Search))
        {
            if (Guid.TryParse(filter.Search, out var id))
                query = query.Where(x => x.Id == id || x.RelatedTicketId == id);
            else
            {
                var pattern = "%" + filter.Search.Replace("!", "!!").Replace("%", "!%").Replace("_", "!_") + "%";
                query = query.Where(x => x.Location != null && EF.Functions.ILike(x.Location, pattern, "!") ||
                    x.Building != null && EF.Functions.ILike(x.Building, pattern, "!") ||
                    x.Topic != null && EF.Functions.ILike(x.Topic, pattern, "!") ||
                    x.ContactEmail != null && EF.Functions.ILike(x.ContactEmail, pattern, "!"));
            }
        }

        var total = await query.CountAsync(ct);
        var rows = await query
            .OrderByDescending(x => x.Priority == "urgent" ? 3 : x.Priority == "high" ? 2 : x.Priority == "normal" ? 1 : 0)
            .ThenBy(x => x.DecidedAt ?? x.CreatedAt).ThenBy(x => x.Sequence)
            .Skip(filter.Offset).Take(filter.Limit).ToArrayAsync(ct);
        await read.CommitAsync(ct);
        var next = rows.Length > 0 && total - filter.Offset > rows.Length ? filter.Offset + rows.Length : (int?)null;
        return new(rows.Select(x => WorkTicket.From(x, true)).ToArray(), total, next, filter.Now);
    }

    public async Task<WorkOverview> OverviewAsync(DateTimeOffset now, TimeSpan window, CancellationToken ct)
    {
        await using var read = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        var open = Open(Kept);
        var byService = await open.GroupBy(x => x.Service)
            .Select(g => new { Service = g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Service, x => x.Count, ct);
        var snapshot = await open.GroupBy(_ => 1).Select(g => new
        {
            Unassigned = g.Count(x => x.AssigneeId == null),
            AwaitingReply = g.Count(x => x.FirstReplyAt == null),
            Access = g.Count(x => x.OwnerId == null)
        }).SingleOrDefaultAsync(ct);
        var overdue = await Overdue(open, now.AddHours(-WorkRules.ReplyHours), now.AddHours(-WorkRules.ResolutionHours)).CountAsync(ct);
        var waiting = await db.Tickets.CountAsync(x => x.Status == SupportRules.Pending, ct);
        var from = now - window;
        var previousFrom = from - window;
        var current = await PeriodAsync(from, now, ct);
        var previous = await PeriodAsync(previousFrom, from, ct);
        await read.CommitAsync(ct);
        return new(now, from, previousFrom, byService.Values.Sum(), snapshot?.Unassigned ?? 0,
            snapshot?.AwaitingReply ?? 0, overdue, snapshot?.Access ?? 0, waiting, current, previous, byService);
    }

    private async Task<WorkPeriod> PeriodAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken ct)
    {
        var opened = await Kept.CountAsync(x => (x.DecidedAt ?? x.CreatedAt) >= from && (x.DecidedAt ?? x.CreatedAt) < to, ct);
        var firstReplies = await Kept.Where(x => x.FirstReplyAt >= from && x.FirstReplyAt < to)
            .GroupBy(_ => 1).Select(g => new
            {
                Count = g.Count(),
                Hours = g.Average(x => (x.FirstReplyAt!.Value - (x.DecidedAt ?? x.CreatedAt)).TotalHours)
            }).SingleOrDefaultAsync(ct);
        var closures = db.WorkEntries.Where(x => x.Action == "close" && x.CreatedAt >= from && x.CreatedAt < to);
        var closed = await closures.Join(Kept, entry => entry.TicketId, ticket => ticket.Id,
                (entry, ticket) => new { entry.CreatedAt, OpenedAt = ticket.DecidedAt ?? ticket.CreatedAt })
            .GroupBy(_ => 1).Select(g => new { Count = g.Count(), Hours = g.Average(x => (x.CreatedAt - x.OpenedAt).TotalHours) })
            .SingleOrDefaultAsync(ct);
        var reopened = await db.WorkEntries.CountAsync(x => (x.Action == "reopen" || x.Action == "unresolved") &&
            x.CreatedAt >= from && x.CreatedAt < to, ct);
        var closedTickets = await closures.Select(x => x.TicketId).Distinct().CountAsync(ct);
        var reopenedAfterClose = await closures.Where(close => db.WorkEntries.Any(entry =>
                entry.TicketId == close.TicketId && entry.Revision > close.Revision && entry.CreatedAt < to &&
                (entry.Action == "reopen" || entry.Action == "unresolved")))
            .Select(x => x.TicketId).Distinct().CountAsync(ct);
        var ai = await db.Tickets.Where(x => x.OwnerId != null &&
                (x.DecidedAt >= from && x.DecidedAt < to || x.AiCompletedAt >= from && x.AiCompletedAt < to))
            .GroupBy(_ => 1).Select(g => new
            {
                Kept = g.Count(x => x.Status == SupportRules.Kept && x.DecidedAt >= from && x.DecidedAt < to),
                Withdrawn = g.Count(x => x.Status == SupportRules.Withdrawn && x.DecidedAt >= from && x.DecidedAt < to),
                Answered = g.Count(x => x.AiOutcome == SupportRules.Ready && x.AiCompletedAt >= from && x.AiCompletedAt < to),
                Unavailable = g.Count(x => x.AiOutcome == SupportRules.Unavailable && x.AiCompletedAt >= from && x.AiCompletedAt < to)
            }).SingleOrDefaultAsync(ct);
        return new(opened, closed?.Count ?? 0, reopened, firstReplies?.Count ?? 0, closedTickets, reopenedAfterClose, firstReplies?.Hours, closed?.Hours,
            ai?.Kept ?? 0, ai?.Withdrawn ?? 0, ai?.Answered ?? 0, ai?.Unavailable ?? 0);
    }

    private static IQueryable<Ticket> Open(IQueryable<Ticket> query) =>
        query.Where(x => x.WorkStatus != WorkRules.Closed);

    private static IQueryable<Ticket> Overdue(IQueryable<Ticket> query, DateTimeOffset reply, DateTimeOffset resolution) =>
        query.Where(x => x.FirstReplyAt == null && (x.DecidedAt ?? x.CreatedAt) < reply ||
            (x.DecidedAt ?? x.CreatedAt) < resolution);

    public async Task<bool> SaveAsync(WorkEntry entry, CancellationToken ct)
    {
        db.WorkEntries.Add(entry);
        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateConcurrencyException)
        {
            db.ChangeTracker.Clear();
            return false;
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
        { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "PK_work_entries" or "IX_work_entries_TicketId_Revision" })
        {
            db.ChangeTracker.Clear();
            return false;
        }
    }
}
