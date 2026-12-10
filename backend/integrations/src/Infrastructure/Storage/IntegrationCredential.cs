namespace Integrations.Infrastructure.Storage;

public sealed class IntegrationCredential
{
    public Guid ConnectionId { get; set; }
    public string MasterKeyId { get; set; } = "";
    public byte[] EncryptedDek { get; set; } = [];
    public byte[] DekNonce { get; set; } = [];
    public byte[] CiphertextPayload { get; set; } = [];
    public byte[] PayloadNonce { get; set; } = [];
    public DateTimeOffset? AccessExpiresAt { get; set; }
    public Guid? RefreshLeaseOwner { get; set; }
    public DateTimeOffset? RefreshLeaseUntil { get; set; }
    public DateTimeOffset RotatedAt { get; set; }
    public int Version { get; set; }
}
