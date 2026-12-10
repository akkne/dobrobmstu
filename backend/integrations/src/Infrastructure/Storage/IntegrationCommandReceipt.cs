namespace Integrations.Infrastructure.Storage;

internal sealed class IntegrationCommandReceipt
{
    public Guid OwnerAccountId { get; set; }
    public string Key { get; set; } = "";
    public string KeyId { get; set; } = "";
    public byte[] Fingerprint { get; set; } = [];
    public Guid Reservation { get; set; }
    public DateTimeOffset LeaseUntil { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public byte[]? EncryptedResponse { get; set; }
    public uint RowVersion { get; set; }
}
