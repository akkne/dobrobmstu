using System.Security.Cryptography;
using System.Text.Json;
using Integrations.Application;
using Integrations.Domain;
using Integrations.Infrastructure.Security;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace Integrations.Integration.Tests;

public sealed class OAuthStateTests
{
    [Fact]
    public async Task OAuthState_WhenBindingIsWrongOrAlreadyConsumed_RejectsRequest()
    {
        await using var test = new TestDatabase();
        await using var database = test.Open();
        await database.Database.MigrateAsync();

        var keys = JsonSerializer.Serialize(new Dictionary<string, string>
        {
            ["test"] = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
        });
        var protector = new AesGcmEnvelopeProtector(new EnvironmentMasterKeyProvider(keys, "test"));
        var store = new OAuthStateStore(database, protector, TimeProvider.System);
        var state = OAuthProof.Generate();
        var binding = OAuthProof.Generate();
        var verifier = OAuthProof.Generate();
        var owner = Guid.NewGuid();
        await store.CreateAsync(owner, "google_calendar", state, binding, verifier, SyncDirection.ImportOnly,
            null, "/settings/integrations", CancellationToken.None);

        Assert.Equal(IntegrationErrorCategory.InvalidOAuthState,
            (await Assert.ThrowsAsync<IntegrationException>(() => store.ConsumeAsync("google_calendar", state,
                OAuthProof.Generate(), false, CancellationToken.None))).Error.Category);
        var valid = await store.ConsumeAsync("google_calendar", state, binding, false, CancellationToken.None);
        Assert.Equal(owner, valid.OwnerAccountId);
        Assert.Equal(verifier, store.ReadVerifier(valid));
        await Assert.ThrowsAsync<IntegrationException>(() => store.ConsumeAsync("google_calendar", state, binding,
            false, CancellationToken.None));
        Assert.Empty((await database.IntegrationOAuthStates.AsNoTracking().SingleAsync()).EncryptedVerifier);
    }
}
