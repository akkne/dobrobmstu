namespace Integrations.Infrastructure.Storage;

public sealed class IntegrationOutboxMessage
{
    public Guid Id { get; set; }
    public string Topic { get; set; } = "";
    public Guid PartitionKey { get; set; }
    public string EventType { get; set; } = "";
    public string PayloadJson { get; set; } = "{}";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? PublishedAt { get; set; }
}
