namespace SupportService.Application;

internal sealed record TicketPage(IReadOnlyList<TicketView> Items, string? NextCursor);
