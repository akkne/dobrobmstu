namespace Integrations.Infrastructure.Storage;

public sealed class IntegrationWebhookSubscription
{
    public Guid Id { get; set; }
    public Guid ConnectionId { get; set; }
    public Guid SyncConfigId { get; set; }
    public string ProviderKey { get; set; } = "";
    public string? ExternalResourceId { get; set; }
    public string VerifierTokenHash { get; set; } = "";
    public long LastMessageNumber { get; set; }
    public string Status { get; set; } = "";
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset RenewAfterAt { get; set; }
    public DateTimeOffset? LastNotificationAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public uint RowVersion { get; set; }
}
