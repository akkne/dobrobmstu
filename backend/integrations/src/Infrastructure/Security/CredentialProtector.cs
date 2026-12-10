using System.Security.Cryptography;
using System.Text.Json;
using Integrations.Application.Abstractions;
using Integrations.Domain;
using Integrations.Infrastructure.Storage;

namespace Integrations.Infrastructure.Security;

internal sealed class CredentialProtector(AesGcmEnvelopeProtector protector, TimeProvider timeProvider)
{
    internal void Protect(IntegrationConnection connection, IntegrationCredential row, DecryptedCredentials credentials)
    {
        var plaintext = JsonSerializer.SerializeToUtf8Bytes(credentials);
        try
        {
            var nextVersion = checked(row.Version + 1);
            var envelope = protector.Protect(plaintext, Context(connection, nextVersion));
            row.MasterKeyId = envelope.MasterKeyId;
            row.EncryptedDek = envelope.EncryptedDek;
            row.DekNonce = envelope.DekNonce;
            row.CiphertextPayload = envelope.CiphertextPayload;
            row.PayloadNonce = envelope.PayloadNonce;
            row.AccessExpiresAt = credentials.ExpiresAt?.ToUniversalTime();
            row.RotatedAt = timeProvider.GetUtcNow();
            row.Version = nextVersion;
        }
        finally
        {
            CryptographicOperations.ZeroMemory(plaintext);
        }
    }

    internal DecryptedCredentials Unprotect(IntegrationConnection connection, IntegrationCredential row)
    {
        var plaintext = protector.Unprotect(ToEnvelope(row), Context(connection, row.Version));
        try
        {
            return JsonSerializer.Deserialize<DecryptedCredentials>(plaintext) ?? throw new CryptographicException();
        }
        finally
        {
            CryptographicOperations.ZeroMemory(plaintext);
        }
    }

    internal void Rewrap(IntegrationConnection connection, IntegrationCredential row)
    {
        var envelope = protector.Rewrap(ToEnvelope(row), Context(connection, row.Version));
        row.MasterKeyId = envelope.MasterKeyId;
        row.EncryptedDek = envelope.EncryptedDek;
        row.DekNonce = envelope.DekNonce;
        row.RotatedAt = timeProvider.GetUtcNow();
    }

    private static EncryptedEnvelope ToEnvelope(IntegrationCredential row) =>
        new(row.MasterKeyId, row.EncryptedDek, row.DekNonce, row.CiphertextPayload, row.PayloadNonce);

    private static string Context(IntegrationConnection connection, int version) =>
        FormattableString.Invariant($"credentials:{connection.Id:D}:{connection.OwnerAccountId:D}:{connection.ProviderKey}:{version}");
}
