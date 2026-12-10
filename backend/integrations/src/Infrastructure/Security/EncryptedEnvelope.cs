namespace Integrations.Infrastructure.Security;

internal sealed record EncryptedEnvelope(
    string MasterKeyId,
    byte[] EncryptedDek,
    byte[] DekNonce,
    byte[] CiphertextPayload,
    byte[] PayloadNonce);
