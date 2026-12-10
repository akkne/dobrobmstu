using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;
using AiContext.Http;
using AiContext.Storage;
using Microsoft.Extensions.Options;

namespace AiContext.Events;

public sealed class RejectionArchive(IOptions<ContextSettings> settings)
{
    private byte[] Key()
    {
        if (settings.Value.QuarantineKey is { Length: > 0 } key) return Convert.FromBase64String(key);
        if (string.IsNullOrWhiteSpace(settings.Value.ServiceKey)) throw new InvalidOperationException("Set Context__QuarantineKey or Context__ServiceKey");
        return HMACSHA256.HashData(Encoding.UTF8.GetBytes(settings.Value.ServiceKey), "ai-context/rejection-archive/v1"u8);
    }

    private static byte[] AssociatedData(string topic, int partition, long offset) =>
        Encoding.UTF8.GetBytes(FormattableString.Invariant($"{topic}/{partition}/{offset}"));

    public byte[] Seal(Delivery delivery)
    {
        // Preserve null vs empty byte arrays, including a Kafka tombstone and a malformed binary key.
        var keySize = delivery.Key?.Length ?? 0;
        var valueSize = delivery.Value?.Length ?? 0;
        var plaintext = new byte[8 + keySize + valueSize];
        BinaryPrimitives.WriteInt32LittleEndian(plaintext, delivery.Key?.Length ?? -1);
        BinaryPrimitives.WriteInt32LittleEndian(plaintext.AsSpan(4), delivery.Value?.Length ?? -1);
        delivery.Key?.CopyTo(plaintext, 8);
        delivery.Value?.CopyTo(plaintext, 8 + keySize);
        var encrypted = new byte[12 + 16 + plaintext.Length];
        var nonce = encrypted.AsSpan(0, 12);
        RandomNumberGenerator.Fill(nonce);
        using var cipher = new AesGcm(Key(), 16);
        cipher.Encrypt(nonce, plaintext, encrypted.AsSpan(28), encrypted.AsSpan(12, 16),
            AssociatedData(delivery.Topic, delivery.Partition, delivery.Offset));
        CryptographicOperations.ZeroMemory(plaintext);
        return encrypted;
    }

    public Delivery Open(RejectedDelivery row)
    {
        var encrypted = row.Archive ?? throw new InvalidOperationException("No archived bytes for this legacy rejection");
        var plaintext = new byte[encrypted.Length - 28];
        using var cipher = new AesGcm(Key(), 16);
        cipher.Decrypt(encrypted.AsSpan(0, 12), encrypted.AsSpan(28), encrypted.AsSpan(12, 16), plaintext,
            AssociatedData(row.Topic, row.Partition, row.Offset));
        var keySize = BinaryPrimitives.ReadInt32LittleEndian(plaintext);
        var valueSize = BinaryPrimitives.ReadInt32LittleEndian(plaintext.AsSpan(4));
        var key = keySize < 0 ? null : plaintext.AsSpan(8, keySize).ToArray();
        var value = valueSize < 0 ? null : plaintext.AsSpan(8 + Math.Max(0, keySize), valueSize).ToArray();
        CryptographicOperations.ZeroMemory(plaintext);
        return new(row.Topic, row.Partition, row.Offset, key, value);
    }
}
