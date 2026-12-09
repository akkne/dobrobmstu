using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Domain;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Infrastructure.Security;

internal sealed class CredentialManager(IntegrationsDatabase database, CredentialProtector protector, TimeProvider timeProvider)
{
    private static readonly TimeSpan RefreshMargin = TimeSpan.FromMinutes(1);
    private static readonly TimeSpan LeaseDuration = TimeSpan.FromSeconds(45);

    internal async Task<DecryptedCredentials> GetAsync(IntegrationConnection connection, IIntegrationProvider provider,
        CancellationToken cancellationToken)
    {
        var query = database.IntegrationCredentials.Where(row => row.ConnectionId == connection.Id);
        var row = await query.AsNoTracking().SingleOrDefaultAsync(cancellationToken)
            ?? throw Error(IntegrationErrorCategory.ReauthorizationRequired);
        var now = timeProvider.GetUtcNow();
        if (row.AccessExpiresAt is null || row.AccessExpiresAt > now.Add(RefreshMargin))
        {
            return protector.Unprotect(connection, row);
        }

        if (provider is not IRefreshableCredentialProvider refreshable)
        {
            throw Error(IntegrationErrorCategory.ReauthorizationRequired);
        }

        var holder = Guid.NewGuid();
        var claimed = await query.Where(record => record.Version == row.Version &&
                (record.RefreshLeaseUntil == null || record.RefreshLeaseUntil <= now))
            .ExecuteUpdateAsync(update => update.SetProperty(record => record.RefreshLeaseOwner, holder)
                .SetProperty(record => record.RefreshLeaseUntil, now.Add(LeaseDuration)), cancellationToken);
        if (claimed != 1)
        {
            // A retry can reuse the new credentials instead of triggering another refresh.
            throw new IntegrationException(new(IntegrationErrorCategory.Transient, TimeSpan.FromSeconds(2)));
        }

        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(TimeSpan.FromSeconds(30));
            var previous = protector.Unprotect(connection, row);
            var refreshed = await refreshable.RefreshAsync(previous, timeout.Token);
            var previousVersion = row.Version;
            protector.Protect(connection, row, refreshed);
            var saved = await query.Where(record => record.Version == previousVersion && record.RefreshLeaseOwner == holder)
                .ExecuteUpdateAsync(update => update
                    .SetProperty(record => record.MasterKeyId, row.MasterKeyId)
                    .SetProperty(record => record.EncryptedDek, row.EncryptedDek)
                    .SetProperty(record => record.DekNonce, row.DekNonce)
                    .SetProperty(record => record.CiphertextPayload, row.CiphertextPayload)
                    .SetProperty(record => record.PayloadNonce, row.PayloadNonce)
                    .SetProperty(record => record.AccessExpiresAt, row.AccessExpiresAt)
                    .SetProperty(record => record.RotatedAt, row.RotatedAt)
                    .SetProperty(record => record.Version, row.Version)
                    .SetProperty(record => record.RefreshLeaseOwner, (Guid?)null)
                    .SetProperty(record => record.RefreshLeaseUntil, (DateTimeOffset?)null), cancellationToken);

            IntegrationTelemetry.CredentialRefreshes.Add(1,
                new KeyValuePair<string, object?>("outcome", saved == 1 ? "succeeded" : "superseded"));
            return saved == 1 ? refreshed : throw Error(IntegrationErrorCategory.Transient);
        }
        catch (IntegrationException exception)
        {
            IntegrationTelemetry.CredentialRefreshes.Add(1,
                new KeyValuePair<string, object?>("outcome", exception.Error.Category.ToString()));
            throw;
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw Error(IntegrationErrorCategory.Transient);
        }
        finally
        {
            // Expiry recovers leases when a process stops or cancellation prevents cleanup.
            if (!cancellationToken.IsCancellationRequested)
            {
                await query.Where(record => record.RefreshLeaseOwner == holder).ExecuteUpdateAsync(update =>
                    update.SetProperty(record => record.RefreshLeaseOwner, (Guid?)null)
                        .SetProperty(record => record.RefreshLeaseUntil, (DateTimeOffset?)null), cancellationToken);
            }
        }
    }

    private static IntegrationException Error(IntegrationErrorCategory error) => new(new(error));
}
