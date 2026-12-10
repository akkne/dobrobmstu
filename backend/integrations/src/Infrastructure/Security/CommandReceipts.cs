using System.Security.Cryptography;
using System.Text.Json;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Infrastructure.Security;

internal sealed class CommandReceipts(IntegrationsDatabase database, IMasterKeyProvider keys,
    AesGcmEnvelopeProtector protector, TimeProvider timeProvider)
{
    internal async Task<T> ExecuteAsync<T>(Guid owner, string key, object command,
        Func<Action<T>, Task<T>> execute, TimeSpan lifetime, CancellationToken token) where T : class
    {
        var query = database.IntegrationCommandReceipts.Where(row => row.OwnerAccountId == owner && row.Key == key);
        var now = timeProvider.GetUtcNow();
        var receipt = await query.SingleOrDefaultAsync(token);
        if (receipt?.ExpiresAt <= now)
        {
            database.IntegrationCommandReceipts.Remove(receipt);
            await database.SaveChangesAsync(token);
            receipt = null;
        }

        if (receipt is not null)
        {
            if (!CryptographicOperations.FixedTimeEquals(receipt.Fingerprint, Fingerprint(command, receipt.KeyId)))
            {
                throw new IntegrationException(new(IntegrationErrorCategory.IdempotencyConflict));
            }

            if (receipt.EncryptedResponse is not null)
            {
                return Read<T>(receipt);
            }

            if (receipt.LeaseUntil > now)
            {
                throw new IntegrationException(new(IntegrationErrorCategory.Conflict));
            }
        }
        else
        {
            receipt = new IntegrationCommandReceipt
            {
                OwnerAccountId = owner,
                Key = key,
                KeyId = keys.ActiveKeyId,
                Fingerprint = Fingerprint(command, keys.ActiveKeyId)
            };
            database.IntegrationCommandReceipts.Add(receipt);
        }

        var reservation = Guid.NewGuid();
        receipt.Reservation = reservation;
        receipt.LeaseUntil = now.AddSeconds(50);
        receipt.ExpiresAt = now.Add(lifetime);
        await database.SaveChangesAsync(token);
        try
        {
            return await execute(result => Save(receipt, result));
        }
        catch
        {
            database.Entry(receipt).State = EntityState.Detached;
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(2));
            try
            {
                await query.Where(row => row.Reservation == reservation && row.EncryptedResponse == null).ExecuteDeleteAsync(timeout.Token);
            }
            catch (Exception exception) when (exception is DbUpdateException or Npgsql.NpgsqlException or OperationCanceledException)
            {
                // Expiry releases the reservation if an immediate cleanup is unavailable.
            }

            throw;
        }
    }

    private byte[] Fingerprint(object command, string keyId)
    {
        var input = JsonSerializer.SerializeToUtf8Bytes(command);
        try
        {
            return HMACSHA256.HashData(keys.GetKey(keyId).Span, input);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(input);
        }
    }

    private T Read<T>(IntegrationCommandReceipt receipt) where T : class
    {
        var envelope = JsonSerializer.Deserialize<EncryptedEnvelope>(receipt.EncryptedResponse!)
            ?? throw new CryptographicException("Invalid integration receipt.");
        var response = protector.Unprotect(envelope, Binding(receipt));
        try
        {
            return JsonSerializer.Deserialize<T>(response) ?? throw new CryptographicException("Invalid integration receipt.");
        }
        finally
        {
            CryptographicOperations.ZeroMemory(response);
        }
    }

    private void Save<T>(IntegrationCommandReceipt receipt, T result) where T : class
    {
        var plaintext = JsonSerializer.SerializeToUtf8Bytes(result);
        try
        {
            receipt.EncryptedResponse = JsonSerializer.SerializeToUtf8Bytes(protector.Protect(plaintext, Binding(receipt)));
        }
        finally
        {
            CryptographicOperations.ZeroMemory(plaintext);
        }
    }

    private static string Binding(IntegrationCommandReceipt receipt) =>
        $"http-receipt:{receipt.OwnerAccountId:D}:{receipt.Key}:{receipt.Reservation:D}";
}
