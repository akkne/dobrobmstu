namespace Integrations.Infrastructure.Storage;

public sealed class IntegrationAuditLog
{
    public Guid Id { get; set; }
    public Guid OwnerAccountId { get; set; }
    public Guid? ConnectionId { get; set; }
    public Guid? ActorAccountId { get; set; }
    public string Action { get; set; } = "";
    public string Outcome { get; set; } = "";
    public string? ErrorCode { get; set; }
    public string MetadataJson { get; set; } = "{}";
    public DateTimeOffset OccurredAt { get; set; }
}
