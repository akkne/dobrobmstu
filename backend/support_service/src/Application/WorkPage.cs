namespace SupportService.Application;

internal sealed record WorkPage(WorkTicket[] Items, int Total, int? NextOffset, DateTimeOffset UpdatedAt);
