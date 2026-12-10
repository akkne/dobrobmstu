using System.Net.Mail;
using System.Security.Cryptography;
using System.Text.Json;
using SupportService.Domain;

namespace SupportService.Application;

internal sealed class TicketService(ITicketStore store, TimeProvider clock)
{
    internal Task<TicketView> CreateAsync(Guid ownerId, Guid commandId, CreateTicket input, CancellationToken ct)
    {
        var location = input.Location?.Trim();
        var description = input.Description?.Trim();
        if (!SupportRules.IsService(input.Service) || location is null or { Length: < 1 or > 120 } ||
            description is null or { Length: < 1 or > 400 } || location.Contains('\0') || description.Contains('\0'))
            throw new SupportFailure(400, "invalid_ticket");

        var ticket = new Ticket
        {
            Id = Guid.NewGuid(),
            CommandId = commandId,
            OwnerId = ownerId,
            Service = input.Service!,
            RequestHash = Hash(new CreateTicket(input.Service, location, description)),
            CreatedAt = clock.GetUtcNow()
        };
        ticket.SetText(location, description);
        return InsertAsync(ticket, OutboxMessage.AdviceRequested, attempt: 1, ct);
    }

    internal async Task<Guid> CreateAccessRequestAsync(Guid commandId, CreateAccessRequest input, CancellationToken ct)
    {
        var email = input.ContactEmail?.Trim();
        var description = input.Description?.Trim();
        if (email is null or { Length: > 254 } || email.Any(char.IsControl) ||
            !MailAddress.TryCreate(email, out var address) || address.Address != email ||
            description is null or { Length: < 1 or > 400 } || description.Contains('\0'))
            throw new SupportFailure(400, "invalid_ticket");

        var ticket = new Ticket
        {
            Id = Guid.NewGuid(),
            CommandId = commandId,
            ContactEmail = email,
            Service = "it",
            RequestHash = Hash(new CreateAccessRequest(email, description)),
            CreatedAt = clock.GetUtcNow()
        };
        ticket.SetText(null, description);
        ticket.Decide(SupportRules.Kept, ticket.CreatedAt);
        return (await InsertAsync(ticket, OutboxMessage.TicketKept, attempt: 0, ct)).Id;
    }

    private async Task<TicketView> InsertAsync(Ticket ticket, string topic, int attempt, CancellationToken ct)
    {
        var existing = await store.FindCommandAsync(ticket.OwnerId, ticket.CommandId, ct);
        if (existing is not null) return Replay(existing, ticket.RequestHash);
        var request = new OutboxMessage
        {
            TicketId = ticket.Id,
            Topic = topic,
            Attempt = attempt,
            AvailableAt = ticket.CreatedAt
        };
        if (await store.InsertAsync(ticket, request, ct)) return TicketView.From(ticket);
        existing = await store.FindCommandAsync(ticket.OwnerId, ticket.CommandId, ct);
        return Replay(existing ?? throw new SupportFailure(503, "support_unavailable"), ticket.RequestHash);
    }

    private static string Hash<T>(T input) =>
        Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(input)));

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
