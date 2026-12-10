using Integrations.Domain;

namespace Integrations.Infrastructure.Storage;

public sealed class IntegrationOAuthState
{
    public string StateHash { get; set; } = "";
    public Guid OwnerAccountId { get; set; }
    public string ProviderKey { get; set; } = "";
    public string BrowserBindingHash { get; set; } = "";
    public byte[] EncryptedVerifier { get; set; } = [];
    public SyncDirection RequestedDirection { get; set; }
    public string RedirectPath { get; set; } = "";
    public Guid? ReconnectConnectionId { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? ConsumedAt { get; set; }
}
