using System.Text.Json.Serialization;
using SupportService.Domain;

namespace SupportService.Application;

internal sealed record TicketView(Guid Id, string Service, string? Location, string? Description,
    string Status, DateTimeOffset CreatedAt, DateTimeOffset? DecidedAt, Advice? Advice,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? ContactEmail)
{
    internal static TicketView From(Ticket ticket) => new(ticket.Id, ticket.Service, ticket.Location,
        ticket.Description, ticket.Status, ticket.CreatedAt, ticket.DecidedAt, ticket.Advice, ticket.ContactEmail);
}
