using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Configuration;
using Integrations.Domain;
using Integrations.Infrastructure.Security;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Infrastructure.Jobs;

internal sealed class WebhookManager(IntegrationsDatabase database, ProviderRegistry providers, ProviderAvailability availability,
    CredentialManager credentials, SyncJobQueue queue, TimeProvider timeProvider, IConfiguration configuration)
{
    internal Uri? Callback(string providerKey)
    {
        if (!Uri.TryCreate(configuration["INTEGRATIONS_PUBLIC_BASE_URL"], UriKind.Absolute, out var origin)
            || origin.Scheme != "https" || origin.IsLoopback || origin.UserInfo.Length != 0 || origin.PathAndQuery != "/"
            || origin.Fragment.Length != 0)
        {
            return null;
        }
        return new Uri(origin, "/api/v1/integrations/webhooks/" + providerKey);
    }

    internal async Task ReceiveAsync(string providerKey, IReadOnlyDictionary<string, string> headers, CancellationToken cancellationToken)
    {
        if (providers.Find(providerKey) is not IWebhookCapableProvider provider || !availability.IsEnabled(provider)
            || provider.ParseNotification(headers) is not { } notification)
        {
            throw Error(IntegrationErrorCategory.PermissionDenied);
        }

        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var now = timeProvider.GetUtcNow();
        var channel = await database.IntegrationWebhookSubscriptions.AsNoTracking().SingleOrDefaultAsync(row =>
            row.Id == notification.ChannelId && row.ProviderKey == providerKey
            && row.ExpiresAt > now && (row.Status == "active" || row.Status == "pending"), cancellationToken);
        if (channel is null || !OAuthProof.Matches(notification.Verifier, channel.VerifierTokenHash)
            || channel.ExternalResourceId is not null && channel.ExternalResourceId != notification.ResourceId)
        {
            throw Error(IntegrationErrorCategory.PermissionDenied);
        }

        if (channel.Status != "active")
        {
            return;
        }

        var updated = await database.IntegrationWebhookSubscriptions.Where(row => row.Id == channel.Id && row.Status == "active"
                && row.LastMessageNumber < notification.MessageNumber)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.LastMessageNumber, notification.MessageNumber)
                .SetProperty(row => row.LastNotificationAt, now), cancellationToken);
        if (updated != 0)
        {
            var config = await database.IntegrationSyncConfigs.AsNoTracking().SingleOrDefaultAsync(row => row.Id == channel.SyncConfigId
                && row.IsEnabled && row.AutomaticSync && database.IntegrationConnections.Any(connection =>
                    connection.Id == row.ConnectionId && connection.Status == ConnectionStatus.Connected), cancellationToken);
            if (config is not null)
            {
                await queue.EnqueueAsync(config.OwnerAccountId, config.ConnectionId, config.Id, JobKinds.Webhook, cancellationToken);
                await database.SaveChangesAsync(cancellationToken);
            }
        }
        await transaction.CommitAsync(cancellationToken);
        IntegrationTelemetry.Webhooks.Add(1, new KeyValuePair<string, object?>("outcome", updated == 0 ? "duplicate" : "accepted"));
    }

    internal async Task RenewAsync(IntegrationSyncJob job, CancellationToken cancellationToken)
    {
        var config = await database.IntegrationSyncConfigs.AsNoTracking().SingleOrDefaultAsync(row => row.Id == job.SyncConfigId
            && row.IsEnabled && row.AutomaticSync && row.Direction != SyncDirection.ExportOnly, cancellationToken);
        var connection = await database.IntegrationConnections.AsNoTracking().SingleOrDefaultAsync(row => row.Id == job.ConnectionId
            && row.OwnerAccountId == job.OwnerAccountId && row.Status == ConnectionStatus.Connected, cancellationToken);
        if (config is null || connection is null)
        {
            throw new OperationCanceledException("Watch is no longer enabled.");
        }

        if (providers.Find(connection.ProviderKey) is not IWebhookCapableProvider provider || !availability.IsEnabled(provider)
            || Callback(connection.ProviderKey) is not { } callback)
        {
            throw new OperationCanceledException("Watch is unavailable.");
        }

        var now = timeProvider.GetUtcNow();
        var channels = await database.IntegrationWebhookSubscriptions.Where(row => row.SyncConfigId == config.Id
            && row.ExpiresAt > now && row.Status == "active").ToListAsync(cancellationToken);
        if (channels.Any(row => row.RenewAfterAt > now))
        {
            return;
        }

        var resource = await database.ExternalResources.AsNoTracking().SingleAsync(row => row.Id == config.ExternalResourceId,
            cancellationToken);
        var calendar = new ExternalCalendar(resource.ExternalResourceId, resource.DisplayName, resource.AccessRole, resource.TimeZone);
        var decrypted = await credentials.GetAsync(connection, provider, cancellationToken);
        var token = OAuthProof.Generate();
        var pending = new IntegrationWebhookSubscription
        {
            Id = Guid.NewGuid(),
            ConnectionId = connection.Id,
            SyncConfigId = config.Id,
            ProviderKey = connection.ProviderKey,
            VerifierTokenHash = OAuthProof.Hash(token),
            Status = "pending",
            ExpiresAt = now.AddMinutes(2),
            RenewAfterAt = now,
            CreatedAt = now
        };
        database.IntegrationWebhookSubscriptions.Add(pending);
        await database.SaveChangesAsync(cancellationToken);
        var watched = await provider.SubscribeAsync(decrypted, calendar, pending.Id, callback, token, cancellationToken);
        var ttl = watched.ExpiresAt - now;
        if (ttl <= TimeSpan.Zero)
        {
            throw Error(IntegrationErrorCategory.InvalidProviderResponse);
        }

        pending.ExpiresAt = watched.ExpiresAt;
        pending.RenewAfterAt = ttl > TimeSpan.FromDays(2) ? watched.ExpiresAt.AddDays(-1) : now + ttl / 2;
        pending.ExternalResourceId = watched.ResourceId;
        pending.Status = await database.IntegrationConnections.AnyAsync(row => row.Id == connection.Id
            && row.Status == ConnectionStatus.Connected, cancellationToken) ? "active" : "stopped";
        await database.SaveChangesAsync(cancellationToken);

        if (pending.Status == "stopped")
        {
            await provider.UnsubscribeAsync(decrypted, watched, cancellationToken);
            return;
        }

        foreach (var channel in channels)
        {
            try
            {
                await provider.UnsubscribeAsync(decrypted, new WebhookSubscription(channel.Id, channel.ExternalResourceId!, channel.ExpiresAt),
                    cancellationToken);
            }
            catch (IntegrationException)
            {
                // A former channel is harmless until its provider-side expiry.
            }
            channel.Status = "stopped";
        }
        await database.SaveChangesAsync(cancellationToken);
        await queue.EnqueueAsync(config.OwnerAccountId, config.ConnectionId, config.Id, JobKinds.Webhook, cancellationToken);
        await database.SaveChangesAsync(cancellationToken);
    }

    private static IntegrationException Error(IntegrationErrorCategory category) => new(new(category));
}
