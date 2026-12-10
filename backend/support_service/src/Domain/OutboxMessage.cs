namespace SupportService.Domain;

internal sealed class OutboxMessage
{
    internal const string AdviceRequested = "support.advice-requested.v1";
    internal const string TicketKept = "support.ticket-kept.v1";

    public Guid Id { get; init; } = Guid.NewGuid();
    public Guid TicketId { get; init; }
    public string Topic { get; init; } = "";
    public int Attempt { get; init; }
    public DateTimeOffset AvailableAt { get; init; }
}
