using System.Security.Cryptography;
using System.Text.Json;
using SupportService.Domain;

namespace SupportService.Application;

internal sealed class TicketService(ITicketStore store, TimeProvider clock)
{
    internal async Task<TicketView> CreateAsync(Guid ownerId, Guid commandId, CreateTicket input, CancellationToken ct)
    {
        var location = input.Location?.Trim();
        var description = input.Description?.Trim();
        if (!SupportRules.IsService(input.Service) || location is null or { Length: < 1 or > 120 } ||
            description is null or { Length: < 1 or > 400 } || location.Contains('\0') || description.Contains('\0'))
            throw new SupportFailure(400, "invalid_ticket");

        var hash = Convert.ToHexString(SHA256.HashData(
            JsonSerializer.SerializeToUtf8Bytes(new CreateTicket(input.Service, location, description))));
        var existing = await store.FindCommandAsync(ownerId, commandId, ct);
        if (existing is not null) return Replay(existing, hash);

        var ticket = new Ticket
        {
            Id = Guid.NewGuid(),
            CommandId = commandId,
            OwnerId = ownerId,
            Service = input.Service!,
            RequestHash = hash,
            CreatedAt = clock.GetUtcNow()
        };
        ticket.SetText(location, description);
        var request = new OutboxMessage
        {
            TicketId = ticket.Id,
            Topic = OutboxMessage.AdviceRequested,
            Attempt = 1,
            AvailableAt = ticket.CreatedAt
        };
        if (await store.InsertAsync(ticket, request, ct)) return TicketView.From(ticket);
        existing = await store.FindCommandAsync(ownerId, commandId, ct);
        return Replay(existing ?? throw new SupportFailure(503, "support_unavailable"), hash);
    }

    internal async Task<TicketView> DecideAsync(Guid ownerId, Guid id, string? decision, CancellationToken ct)
    {
        var status = decision switch
        {
            "keep" => SupportRules.Kept,
            "withdraw" => SupportRules.Withdrawn,
            _ => throw new SupportFailure(400, "invalid_decision")
        };

        var ticket = await RequireAsync(id, ownerId, ct);
        if (ticket.Status == status) return TicketView.From(ticket);
        if (ticket.Status is not (SupportRules.Ready or SupportRules.Unavailable))
            throw new SupportFailure(409, "decision_conflict");

        var now = clock.GetUtcNow();
        ticket.Decide(status, now);
        var message = status == SupportRules.Kept
            ? new OutboxMessage { TicketId = id, Topic = OutboxMessage.TicketKept, AvailableAt = now }
            : null;
        if (await store.SaveAsync(message, ct)) return TicketView.From(ticket);
        ticket = await RequireAsync(id, ownerId, ct);
        if (ticket.Status == status) return TicketView.From(ticket);
        throw new SupportFailure(409, "decision_conflict");
    }

    internal Task<TicketPage> ListAsync(Guid? ownerId, long cursor, int limit, CancellationToken ct)
    {
        if (cursor < 1 || limit is < 1 or > 100)
            throw new SupportFailure(400, "invalid_page");
        return store.ListAsync(ownerId, cursor, limit, ct);
    }

    private async Task<Ticket> RequireAsync(Guid id, Guid ownerId, CancellationToken ct) =>
        await store.FindAsync(id, ownerId, ct) ?? throw new SupportFailure(404, "ticket_not_found");

    private static TicketView Replay(Ticket ticket, string hash) => ticket.RequestHash == hash
        ? TicketView.From(ticket) : throw new SupportFailure(409, "idempotency_conflict");
}
