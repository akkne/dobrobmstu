using System.Security.Cryptography;
using System.Text.Json;
using SupportService.Domain;

namespace SupportService.Application;

internal sealed class WorkService(IWorkStore store, TimeProvider clock)
{
    internal Task<WorkPage> ListAsync(string? view, string? service, string? status, string? priority,
        string? search, Guid actor, int offset, int limit, DateTimeOffset? from, DateTimeOffset? to, CancellationToken ct)
    {
        view ??= "attention";
        search = search?.Trim();
        if (view is not ("all" or "open" or "attention" or "mine" or "unassigned" or "overdue" or "access" or "awaiting_reply") ||
            service is not null && !SupportRules.IsService(service) || status is not null && !WorkRules.IsStatus(status) ||
            priority is not null && !WorkRules.IsPriority(priority) || search is { Length: > 254 } ||
            offset < 0 || limit is < 1 or > 100 || from >= to)
            throw new SupportFailure(400, "invalid_input");
        return store.ListAsync(new(view, service, status, priority, search, actor, offset, limit, clock.GetUtcNow(), from, to), ct);
    }

    internal Task<WorkOverview> OverviewAsync(int days, CancellationToken ct)
    {
        if (days is not (1 or 7 or 30)) throw new SupportFailure(400, "invalid_input");
        return store.OverviewAsync(clock.GetUtcNow(), TimeSpan.FromDays(days), ct);
    }

    internal async Task<WorkThread> ThreadAsync(Guid id, Guid? owner, int? before, CancellationToken ct)
    {
        if (before is < 1) throw new SupportFailure(400, "invalid_input");
        var ticket = await RequireAsync(id, owner, ct);
        var history = await store.HistoryAsync(id, !owner.HasValue, before ?? int.MaxValue, ct);
        const int pageSize = 100;
        var next = history.Length > pageSize ? history[pageSize - 1].Revision : (int?)null;
        return new(WorkTicket.From(ticket, !owner.HasValue),
            history.Take(pageSize).Reverse().Select(entry => WorkEvent.From(entry, !owner.HasValue)).ToArray(), next);
    }

    internal async Task<WorkThread> ChangeAsync(Guid id, Guid actor, bool staff, Guid key, WorkCommand command,
        Func<Guid, CancellationToken, Task<bool>> isAssignee, CancellationToken ct)
    {
        var owner = staff ? (Guid?)null : actor;
        var ticket = await RequireAsync(id, owner, ct);
        var hash = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(command)));
        var replay = await store.FindCommandAsync(id, key, ct);
        if (replay is not null) return await ReplayAsync(replay);
        if (ticket.Revision != command.Revision) throw new SupportFailure(409, "work_conflict");
        var now = clock.GetUtcNow();
        var action = command.Action;
        var text = Normalize(command.Text, 1500);
        var closed = ticket.WorkStatus == WorkRules.Closed;
        string? value = null;

        switch (action)
        {
            case "assign" when staff && !closed:
                if (command.AssigneeId is Guid assignee && !await isAssignee(assignee, ct))
                    throw new SupportFailure(400, "invalid_assignee");
                ticket.Assign(command.AssigneeId);
                value = command.AssigneeId?.ToString();
                break;
            case "transfer" when staff && !closed && command.Service is not null && SupportRules.IsService(command.Service):
                if (ticket.Service == command.Service) throw new SupportFailure(400, "invalid_input");
                ticket.Transfer(command.Service);
                value = command.Service;
                break;
            case "classify" when staff && WorkRules.IsPriority(command.Priority):
                var topic = Normalize(command.Topic, 80);
                var building = Normalize(command.Building, 120);
                ticket.Classify(command.Priority!, topic, building);
                value = JsonSerializer.Serialize(new { command.Priority, Topic = topic, Building = building });
                break;
            case "link" when staff:
                if (command.RelatedTicketId is Guid related)
                {
                    if (related == id) throw new SupportFailure(400, "invalid_input");
                    await RequireAsync(related, null, ct);
                }
                ticket.Link(command.RelatedTicketId);
                value = command.RelatedTicketId?.ToString();
                break;
            case "reply" or "clarify" when staff && !closed && text is not null:
                if (ticket.OwnerId is null) throw new SupportFailure(400, "invalid_input");
                ticket.Reply(now, action == "clarify");
                break;
            case "external_reply" when staff && !closed && ticket.OwnerId is null && text is not null:
                ticket.Reply(now, clarification: false);
                break;
            case "note" when staff && text is not null:
                break;
            case "requester_reply" when !staff && !closed && text is not null:
                if (ticket.WorkStatus == WorkRules.Waiting) ticket.Resume();
                break;
            case "close" when staff && !closed:
                ticket.Close(now);
                break;
            case "reopen" when staff && closed:
            case "unresolved" when !staff && closed:
                ticket.Reopen();
                break;
            case "resolved" when !staff && closed:
                var last = (await store.HistoryAsync(id, false, int.MaxValue, ct)).FirstOrDefault();
                if (last?.Action == "resolved") throw new SupportFailure(409, "work_conflict");
                break;
            default:
                throw new SupportFailure(400, "invalid_action");
        }

        ticket.AdvanceWorkRevision();
        var entry = new WorkEntry
        {
            TicketId = id,
            CommandId = key,
            ActorId = actor,
            Action = action,
            RequestHash = hash,
            IsPublic = WorkRules.IsPublic(action),
            Text = text,
            Value = value,
            CreatedAt = now,
            Revision = ticket.Revision
        };
        if (await store.SaveAsync(entry, ct)) return await ThreadAsync(id, owner, null, ct);
        replay = await store.FindCommandAsync(id, key, ct);
        if (replay is not null) return await ReplayAsync(replay);
        throw new SupportFailure(409, "work_conflict");

        Task<WorkThread> ReplayAsync(WorkEntry existing)
        {
            if (existing.ActorId != actor || existing.RequestHash != hash)
                throw new SupportFailure(409, "idempotency_conflict");
            return ThreadAsync(id, owner, null, ct);
        }
    }

    private async Task<Ticket> RequireAsync(Guid id, Guid? owner, CancellationToken ct) =>
        await store.FindAsync(id, owner, ct) ?? throw new SupportFailure(404, "ticket_not_found");

    private static string? Normalize(string? value, int maxLength)
    {
        value = value?.Trim();
        if (value is { Length: 0 }) return null;
        if (value is not null && (value.Length > maxLength || value.Contains('\0')))
            throw new SupportFailure(400, "invalid_input");
        return value;
    }
}
