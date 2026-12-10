using System.Security.Cryptography;
using System.Text.Json;
using Integrations.Application;
using Integrations.Configuration;
using Integrations.Domain;
using Integrations.Infrastructure.Jobs;
using Integrations.Infrastructure.Providers;
using Integrations.Infrastructure.Providers.Google;
using Integrations.Infrastructure.Security;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace Integrations.Integration.Tests;

public sealed class WebhookTests
{
    [Fact]
    public async Task Webhook_WhenInvalidOrReplayed_EnqueuesOnlyTheAuthenticatedNewMessage()
    {
        await using var test = new TestDatabase();
        await using var database = test.Open();
        await database.Database.MigrateAsync();
        var time = TimeProvider.System;
        var now = time.GetUtcNow();
        var connection = new IntegrationConnection
        {
            Id = Guid.NewGuid(),
            OwnerAccountId = Guid.NewGuid(),
            ProviderKey = GoogleCalendarProvider.Key,
            ExternalAccountId = "test",
            ExternalAccountLabel = "Test",
            CreatedAt = now
        };
        connection.TryTransition(ConnectionStatus.Connected, now);
        var resource = new ExternalResource
        {
            Id = Guid.NewGuid(),
            ConnectionId = connection.Id,
            ExternalResourceId = "cal",
            DisplayName = "Test"
        };
        var settings = new IntegrationSyncConfig
        {
            Id = Guid.NewGuid(),
            OwnerAccountId = connection.OwnerAccountId,
            ConnectionId = connection.Id,
            ExternalResourceId = resource.Id,
            IsEnabled = true,
            AutomaticSync = true,
            InternalTargetKind = "personal_calendar",
            InternalTargetId = "default"
        };
        var token = OAuthProof.Generate();
        var channel = new IntegrationWebhookSubscription
        {
            Id = Guid.NewGuid(),
            ProviderKey = GoogleCalendarProvider.Key,
            ConnectionId = connection.Id,
            SyncConfigId = settings.Id,
            Status = "active",
            CreatedAt = now,
            ExpiresAt = now.AddHours(1),
            RenewAfterAt = now.AddMinutes(30),
            VerifierTokenHash = OAuthProof.Hash(token),
            ExternalResourceId = "resource-test"
        };
        database.AddRange(connection, resource, settings, channel);
        await database.SaveChangesAsync();
        database.ChangeTracker.Clear();

        using var client = new HttpClient();
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["GOOGLE_CALENDAR_ENABLED"] = "true",
            ["GOOGLE_OAUTH_CLIENT_ID"] = "fixture",
            ["GOOGLE_OAUTH_CLIENT_SECRET"] = "fixture",
            ["INTEGRATIONS_PUBLIC_BASE_URL"] = "https://portal.example.invalid"
        }).Build();
        var http = new ProviderHttp(client, time);
        var providers = new ProviderRegistry([new GoogleCalendarProvider(http, new GoogleOAuthClient(http, config, time))]);
        var keys = JsonSerializer.Serialize(new Dictionary<string, string>
        {
            ["test"] = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
        });
        var protector = new CredentialProtector(new AesGcmEnvelopeProtector(new EnvironmentMasterKeyProvider(keys, "test")), time);
        var manager = new WebhookManager(database, providers, new ProviderAvailability(config),
            new CredentialManager(database, protector, time), new SyncJobQueue(database, time), time, config);
        var headers = new Dictionary<string, string>
        {
            ["X-Goog-Channel-ID"] = channel.Id.ToString("D"),
            ["X-Goog-Resource-ID"] = "resource-test",
            ["X-Goog-Resource-State"] = "exists",
            ["X-Goog-Message-Number"] = "5",
            ["X-Goog-Channel-Token"] = OAuthProof.Generate()
        };
        await Assert.ThrowsAsync<IntegrationException>(() => manager.ReceiveAsync(GoogleCalendarProvider.Key, headers, CancellationToken.None));
        Assert.Empty(await database.IntegrationSyncJobs.ToListAsync());

        headers["X-Goog-Channel-Token"] = token;
        await manager.ReceiveAsync(GoogleCalendarProvider.Key, headers, CancellationToken.None);
        await manager.ReceiveAsync(GoogleCalendarProvider.Key, headers, CancellationToken.None);
        Assert.Equal(JobKinds.Webhook, (await database.IntegrationSyncJobs.SingleAsync()).JobKind);
        Assert.Equal(5, await database.IntegrationWebhookSubscriptions.Select(row => row.LastMessageNumber).SingleAsync());
    }
}
