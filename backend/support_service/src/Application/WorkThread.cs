namespace SupportService.Application;

internal sealed record WorkThread(WorkTicket Ticket, WorkEvent[] History, int? BeforeRevision);
