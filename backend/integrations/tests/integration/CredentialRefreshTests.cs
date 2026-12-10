using System.Security.Cryptography;
using System.Text.Json;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Domain;
using Integrations.Infrastructure.Security;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace Integrations.Integration.Tests;

public sealed class CredentialRefreshTests
{
    [Fact]
    public async Task Refresh_WhenTenWorkersRace_OnlyOneExchangesToken()
    {
        await using var test = new TestDatabase();
        await using var setup = test.Open();
        await setup.Database.MigrateAsync();
        var time = TimeProvider.System;
        var now = time.GetUtcNow();
        var connection = new IntegrationConnection
        {
            Id = Guid.NewGuid(),
            OwnerAccountId = Guid.NewGuid(),
            ProviderKey = "refresh_test",
            ExternalAccountId = "test",
            ExternalAccountLabel = "Test",
            CreatedAt = now
        };
        connection.TryTransition(ConnectionStatus.Connected, now);
        var keys = JsonSerializer.Serialize(new Dictionary<string, string>
        {
            ["test"] = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
        });
        var protector = new CredentialProtector(new AesGcmEnvelopeProtector(new EnvironmentMasterKeyProvider(keys, "test")), time);
        var credential = new IntegrationCredential { ConnectionId = connection.Id };
        protector.Protect(connection, credential, new DecryptedCredentials
        {
            AccessToken = "expired-test-token",
            RefreshToken = "test-refresh",
            ExpiresAt = now.AddMinutes(-1)
        });
        setup.AddRange(connection, credential);
        await setup.SaveChangesAsync();

        var provider = new RefreshProvider();
        async Task<string?> AttemptAsync()
        {
            await using var database = test.Open();
            var manager = new CredentialManager(database, protector, time);
            try
            {
                return (await manager.GetAsync(connection, provider, CancellationToken.None)).AccessToken;
            }
            catch (IntegrationException exception) when (exception.Error.Category == IntegrationErrorCategory.Transient)
            {
                return null;
            }
        }

        var first = AttemptAsync();
        await provider.Started.Task.WaitAsync(TimeSpan.FromSeconds(5));
        try
        {
            var concurrent = await Task.WhenAll(Enumerable.Range(0, 9).Select(_ => AttemptAsync()));
            Assert.All(concurrent, item => Assert.Null(item));
        }
        finally
        {
            provider.Release.TrySetResult();
        }
        Assert.Equal("fresh-test-token", await first);
        Assert.Equal("fresh-test-token", await AttemptAsync());
        Assert.Equal(1, provider.Calls);
    }

    private sealed class RefreshProvider : IRefreshableCredentialProvider
    {
        private int _calls;
        internal int Calls => _calls;
        internal TaskCompletionSource Started { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        internal TaskCompletionSource Release { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public ProviderDescriptor Descriptor { get; } = new("refresh_test", ProviderCategory.Calendar, AuthKind.OAuth2Pkce, "Тест", "Test");
        public ProviderCapabilities Capabilities { get; } = new([], 1);

        public async Task<DecryptedCredentials> RefreshAsync(DecryptedCredentials credentials, CancellationToken cancellationToken)
        {
            Interlocked.Increment(ref _calls);
            Started.TrySetResult();
            await Release.Task.WaitAsync(cancellationToken);
            return new DecryptedCredentials
            {
                AccessToken = "fresh-test-token",
                RefreshToken = credentials.RefreshToken,
                ExpiresAt = TimeProvider.System.GetUtcNow().AddHours(1)
            };
        }

        public Task<ProviderHealthResult> CheckHealthAsync(DecryptedCredentials credentials, CancellationToken cancellationToken) =>
            Task.FromResult(new ProviderHealthResult());
    }
}
