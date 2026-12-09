using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Integrations.Application;
using Integrations.Domain;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Infrastructure.Security;

internal sealed class OAuthStateStore(IntegrationsDatabase database, AesGcmEnvelopeProtector protector, TimeProvider timeProvider)
{
    internal async Task<DateTimeOffset> CreateAsync(Guid owner, string providerKey, string state, string binding,
        string verifier, SyncDirection direction, Guid? reconnect, string redirectPath, CancellationToken cancellationToken,
        Action<DateTimeOffset>? beforeSave = null)
    {
        var row = new IntegrationOAuthState
        {
            StateHash = OAuthProof.Hash(state),
            OwnerAccountId = owner,
            ProviderKey = providerKey,
            BrowserBindingHash = OAuthProof.Hash(binding),
            RequestedDirection = direction,
            ReconnectConnectionId = reconnect,
            RedirectPath = redirectPath,
            ExpiresAt = timeProvider.GetUtcNow().AddMinutes(10)
        };
        var plaintext = Encoding.ASCII.GetBytes(verifier);
        try
        {
            row.EncryptedVerifier = JsonSerializer.SerializeToUtf8Bytes(protector.Protect(plaintext, BindState(row)));
        }
        finally
        {
            CryptographicOperations.ZeroMemory(plaintext);
        }

        database.IntegrationOAuthStates.Add(row);
        beforeSave?.Invoke(row.ExpiresAt);
        await database.SaveChangesAsync(cancellationToken);
        return row.ExpiresAt;
    }

    internal async Task<IntegrationOAuthState> ConsumeAsync(string providerKey, string state, string binding,
        bool cancelled, CancellationToken cancellationToken)
    {
        if (state.Length != 43 || binding.Length != 43)
        {
            throw InvalidState();
        }

        var hash = OAuthProof.Hash(state);
        var now = timeProvider.GetUtcNow();
        var pending = database.IntegrationOAuthStates.Where(row => row.StateHash == hash && row.ProviderKey == providerKey
            && row.ExpiresAt > now && row.ConsumedAt == null);
        var stateRow = await pending.AsNoTracking().SingleOrDefaultAsync(cancellationToken);
        if (stateRow is null || !OAuthProof.Matches(binding, stateRow.BrowserBindingHash))
        {
            throw InvalidState();
        }

        var consumed = await pending.ExecuteUpdateAsync(update => update
            .SetProperty(row => row.ConsumedAt, now)
            .SetProperty(row => row.EncryptedVerifier, Array.Empty<byte>()), cancellationToken);
        if (consumed != 1)
        {
            throw InvalidState();
        }

        if (cancelled)
        {
            stateRow.EncryptedVerifier = [];
        }

        return stateRow;
    }

    internal string ReadVerifier(IntegrationOAuthState row)
    {
        var envelope = JsonSerializer.Deserialize<EncryptedEnvelope>(row.EncryptedVerifier) ?? throw InvalidState();
        var verifier = protector.Unprotect(envelope, BindState(row));
        try
        {
            return Encoding.ASCII.GetString(verifier);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(verifier);
        }
    }

    private static string BindState(IntegrationOAuthState row) =>
        $"oauth-state:{row.StateHash}:{row.OwnerAccountId:D}:{row.ProviderKey}:{row.BrowserBindingHash}";

    private static IntegrationException InvalidState() => new(new(IntegrationErrorCategory.InvalidOAuthState));
}
