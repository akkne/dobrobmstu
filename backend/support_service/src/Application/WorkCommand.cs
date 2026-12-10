namespace SupportService.Application;

internal sealed record WorkCommand(int Revision, string? Action, string? Text, Guid? AssigneeId,
    string? Service, string? Priority, string? Topic, string? Building, Guid? RelatedTicketId);
