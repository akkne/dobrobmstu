using System.Security.Cryptography;
using System.Text;
using Integrations.Application.Abstractions;

namespace Integrations.Infrastructure.Security;

internal sealed class AesGcmEnvelopeProtector(IMasterKeyProvider keys)
{
    internal const int KeySize = 32;
    internal const int NonceSize = 12;
    internal const int TagSize = 16;

    internal EncryptedEnvelope Protect(ReadOnlySpan<byte> plaintext, string context)
    {
        var dek = RandomNumberGenerator.GetBytes(KeySize);
        try
        {
            var keyId = keys.ActiveKeyId;
            var (wrapped, dekNonce) = Encrypt(keys.GetKey(keyId).Span, dek, Encoding.UTF8.GetBytes($"wrap:{keyId}:{context}"));
            var (payload, payloadNonce) = Encrypt(dek, plaintext, Encoding.UTF8.GetBytes($"payload:{context}"));
            return new EncryptedEnvelope(keyId, wrapped, dekNonce, payload, payloadNonce);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(dek);
        }
    }

    internal byte[] Unprotect(EncryptedEnvelope envelope, string context)
    {
        var dek = Unwrap(envelope, context);
        try
        {
            return Decrypt(dek, envelope.CiphertextPayload, envelope.PayloadNonce, Encoding.UTF8.GetBytes($"payload:{context}"));
        }
        finally
        {
            CryptographicOperations.ZeroMemory(dek);
        }
    }

    internal EncryptedEnvelope Rewrap(EncryptedEnvelope envelope, string context)
    {
        var keyId = keys.ActiveKeyId;
        if (keyId == envelope.MasterKeyId)
        {
            return envelope;
        }

        var dek = Unwrap(envelope, context);
        try
        {
            var (wrapped, nonce) = Encrypt(keys.GetKey(keyId).Span, dek, Encoding.UTF8.GetBytes($"wrap:{keyId}:{context}"));
            return envelope with { MasterKeyId = keyId, EncryptedDek = wrapped, DekNonce = nonce };
        }
        finally
        {
            CryptographicOperations.ZeroMemory(dek);
        }
    }

    private byte[] Unwrap(EncryptedEnvelope envelope, string context) =>
        Decrypt(keys.GetKey(envelope.MasterKeyId).Span, envelope.EncryptedDek, envelope.DekNonce,
            Encoding.UTF8.GetBytes($"wrap:{envelope.MasterKeyId}:{context}"));

    private static (byte[] Ciphertext, byte[] Nonce) Encrypt(ReadOnlySpan<byte> key, ReadOnlySpan<byte> plaintext, byte[] aad)
    {
        var nonce = RandomNumberGenerator.GetBytes(NonceSize);
        var ciphertext = new byte[plaintext.Length + TagSize];
        using var cipher = new AesGcm(key, TagSize);
        cipher.Encrypt(nonce, plaintext, ciphertext.AsSpan(0, plaintext.Length), ciphertext.AsSpan(plaintext.Length), aad);
        return (ciphertext, nonce);
    }

    private static byte[] Decrypt(ReadOnlySpan<byte> key, ReadOnlySpan<byte> ciphertext, ReadOnlySpan<byte> nonce, byte[] aad)
    {
        if (ciphertext.Length < TagSize || nonce.Length != NonceSize)
        {
            throw new CryptographicException("Invalid integration envelope.");
        }

        var plaintext = new byte[ciphertext.Length - TagSize];
        using var cipher = new AesGcm(key, TagSize);
        cipher.Decrypt(nonce, ciphertext[..^TagSize], ciphertext[^TagSize..], plaintext, aad);
        return plaintext;
    }
}
