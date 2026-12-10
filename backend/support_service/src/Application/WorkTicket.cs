using SupportService.Domain;

namespace SupportService.Application;

internal sealed record WorkTicket(Guid Id, string Service, string? Location, string? Description,
    string? ContactEmail, string Status, string Priority, string? Topic, string? Building, Guid? AssigneeId,
    Guid? RelatedTicketId, int Revision, DateTimeOffset OpenedAt, DateTimeOffset ReplyDueAt,
    DateTimeOffset ResolutionDueAt, DateTimeOffset? FirstReplyAt, DateTimeOffset? ClosedAt, int ReopenCount)
{
    internal static WorkTicket From(Ticket ticket, bool staff)
    {
        var opened = ticket.DecidedAt ?? ticket.CreatedAt;
        return new(ticket.Id, ticket.Service, ticket.Location, ticket.Description, staff ? ticket.ContactEmail : null,
            ticket.WorkStatus, ticket.Priority, ticket.Topic, ticket.Building, staff ? ticket.AssigneeId : null,
            staff ? ticket.RelatedTicketId : null, ticket.Revision, opened, opened.AddHours(WorkRules.ReplyHours),
            opened.AddHours(WorkRules.ResolutionHours), ticket.FirstReplyAt, ticket.ClosedAt, ticket.ReopenCount);
    }
}
