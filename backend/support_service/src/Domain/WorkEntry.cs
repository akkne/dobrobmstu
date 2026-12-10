namespace SupportService.Domain;

internal sealed class WorkEntry
{
    public Guid TicketId { get; init; }
    public Guid CommandId { get; init; }
    public Guid ActorId { get; init; }
    public string Action { get; init; } = "";
    public string RequestHash { get; init; } = "";
    public bool IsPublic { get; init; }
    public string? Text { get; init; }
    public string? Value { get; init; }
    public DateTimeOffset CreatedAt { get; init; }
    public int Revision { get; init; }
}
