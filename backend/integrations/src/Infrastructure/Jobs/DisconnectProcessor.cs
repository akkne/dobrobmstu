using System.Security.Cryptography;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Domain;
using Integrations.Infrastructure.Security;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Infrastructure.Jobs;

internal sealed class DisconnectProcessor(IntegrationsDatabase database, CredentialProtector protector, ProviderRegistry providers,
    TimeProvider timeProvider)
{
    internal async Task RunAsync(IntegrationSyncJob job, CancellationToken cancellationToken)
    {
        var connection = await database.IntegrationConnections.SingleOrDefaultAsync(row => row.Id == job.ConnectionId
            && row.OwnerAccountId == job.OwnerAccountId, cancellationToken);
        if (connection?.Status != ConnectionStatus.Disconnecting)
        {
            return;
        }

        var credential = await database.IntegrationCredentials.SingleOrDefaultAsync(row => row.ConnectionId == connection.Id,
            cancellationToken);
        var channelRows = await database.IntegrationWebhookSubscriptions.Where(row => row.ConnectionId == connection.Id
            && row.ExternalResourceId != null && row.Status != "stopped").ToListAsync(cancellationToken);
        var providerFailed = false;
        if (credential is not null)
        {
            var provider = providers.Find(connection.ProviderKey);
            try
            {
                using var revokeLimit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
                revokeLimit.CancelAfter(TimeSpan.FromSeconds(25));
                await RevokeAsync(provider, protector.Unprotect(connection, credential), channelRows, revokeLimit.Token);
            }
            catch (Exception exception) when (exception is IntegrationException or CryptographicException
                || exception is OperationCanceledException && !cancellationToken.IsCancellationRequested)
            {
                providerFailed = true;
            }
        }

        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var configIds = database.IntegrationSyncConfigs.Where(row => row.ConnectionId == connection.Id).Select(row => row.Id);
        var attached = database.IntegrationCalendarEvents.Where(row => row.OwnerAccountId == connection.OwnerAccountId
            && row.TargetSyncConfigId != null && configIds.Contains(row.TargetSyncConfigId.Value));
        if (job.PayloadJson.Contains("purge_imported", StringComparison.Ordinal))
        {
            await attached.Where(row => row.OriginSyncConfigId != null).ExecuteDeleteAsync(cancellationToken);
        }
        await attached.ExecuteUpdateAsync(setters => setters.SetProperty(row => row.TargetSyncConfigId, (Guid?)null), cancellationToken);
        await database.IntegrationCredentials.Where(row => row.ConnectionId == connection.Id).ExecuteDeleteAsync(cancellationToken);
        await database.IntegrationWebhookSubscriptions.Where(row => row.ConnectionId == connection.Id).ExecuteDeleteAsync(cancellationToken);
        await database.IntegrationOAuthStates.Where(row => row.ReconnectConnectionId == connection.Id).ExecuteDeleteAsync(cancellationToken);
        await database.IntegrationSyncConfigs.Where(row => row.ConnectionId == connection.Id && row.IsEnabled)
            .ExecuteUpdateAsync(setters => setters.SetProperty(row => row.IsEnabled, false), cancellationToken);
        var now = timeProvider.GetUtcNow();
        connection.TryTransition(ConnectionStatus.Disconnected, now);
        connection.GrantedScopes = [];
        connection.LastErrorCode = providerFailed ? "revocation_unconfirmed" : null;
        database.IntegrationAuditLogs.Add(new()
        {
            Id = Guid.NewGuid(),
            OwnerAccountId = connection.OwnerAccountId,
            ConnectionId = connection.Id,
            Action = "connection.disconnected",
            Outcome = "success",
            ErrorCode = connection.LastErrorCode,
            OccurredAt = now
        });
        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    private static async Task RevokeAsync(IIntegrationProvider? provider, DecryptedCredentials credential,
        IEnumerable<IntegrationWebhookSubscription> channels, CancellationToken cancellationToken)
    {
        IntegrationException? failure = null;
        if (provider is IWebhookCapableProvider webhook)
        {
            foreach (var channel in channels)
            {
                try
                {
                    await webhook.UnsubscribeAsync(credential, new WebhookSubscription(channel.Id, channel.ExternalResourceId!,
                        channel.ExpiresAt), cancellationToken);
                }
                catch (IntegrationException exception)
                {
                    failure = exception;
                }
            }
        }

        if (provider is IRevocableCredentialProvider revocable)
        {
            await revocable.RevokeAsync(credential, cancellationToken);
        }

        if (failure is not null)
        {
            throw failure;
        }
    }
}
