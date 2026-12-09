using System.Data;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Configuration;
using Integrations.Domain;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;

namespace Integrations.Infrastructure.Security;

internal sealed class ConnectionAuthorizationStore(IntegrationsDatabase database, CredentialProtector protector,
    TimeProvider timeProvider, IOptions<IntegrationSettings> settings)
{
    internal async Task<Guid> CompleteAsync(Guid owner, IIntegrationProvider provider, ProviderAuthorization authorization,
        Guid? reconnect, CancellationToken cancellationToken, Action<IntegrationConnection>? beforeSave = null)
    {
        if (authorization.ExternalAccountId.Length is 0 or > 255 || authorization.AccountLabel.Length is 0 or > 255)
        {
            throw Error(IntegrationErrorCategory.InvalidProviderResponse);
        }

        await using var transaction = await database.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        try
        {
            var now = timeProvider.GetUtcNow();
            var providerKey = provider.Descriptor.ProviderKey;
            var owned = database.IntegrationConnections.Where(row => row.OwnerAccountId == owner);
            var connection = reconnect is { } id
                ? await owned.SingleOrDefaultAsync(row => row.Id == id && row.ProviderKey == providerKey, cancellationToken)
                    ?? throw Error(IntegrationErrorCategory.NotFound)
                : await CreateAsync(owned, owner, provider, authorization, now, cancellationToken);
            if (connection.ExternalAccountId != authorization.ExternalAccountId
                || !connection.TryTransition(ConnectionStatus.Connected, now))
            {
                throw Error(IntegrationErrorCategory.Conflict);
            }

            var credential = await database.IntegrationCredentials.FindAsync([connection.Id], cancellationToken);
            if (credential?.RefreshLeaseUntil > now)
            {
                throw Error(IntegrationErrorCategory.Conflict);
            }

            if (credential is null)
            {
                credential = new IntegrationCredential { ConnectionId = connection.Id };
                database.IntegrationCredentials.Add(credential);
            }

            protector.Protect(connection, credential, authorization.Credentials);
            credential.RefreshLeaseOwner = null;
            credential.RefreshLeaseUntil = null;
            connection.ExternalAccountLabel = authorization.AccountLabel;
            connection.GrantedScopes = authorization.Credentials.Scopes.ToArray();
            connection.LastHealthCheckAt = now;
            connection.LastErrorCode = null;
            await UpdateResourcesAsync(connection.Id, authorization.Calendars, now, cancellationToken);
            database.IntegrationAuditLogs.Add(new()
            {
                Id = Guid.NewGuid(),
                ConnectionId = connection.Id,
                OwnerAccountId = owner,
                ActorAccountId = owner,
                Action = reconnect is null ? "connection.created" : "connection.reauthorized",
                Outcome = "success",
                OccurredAt = now
            });
            beforeSave?.Invoke(connection);
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return connection.Id;
        }
        catch (DbUpdateConcurrencyException)
        {
            throw Error(IntegrationErrorCategory.Conflict);
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException postgres
            && postgres.SqlState is PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.SerializationFailure)
        {
            throw Error(IntegrationErrorCategory.Conflict);
        }
        catch (PostgresException exception) when (exception.SqlState == PostgresErrorCodes.SerializationFailure)
        {
            throw Error(IntegrationErrorCategory.Conflict);
        }
    }

    internal async Task UpdateResourcesAsync(Guid connectionId, IReadOnlyList<ExternalCalendar> calendars,
        DateTimeOffset now, CancellationToken cancellationToken)
    {
        var known = await database.ExternalResources.Where(row => row.ConnectionId == connectionId)
            .ToDictionaryAsync(row => row.ExternalResourceId, cancellationToken);
        foreach (var calendar in calendars.DistinctBy(calendar => calendar.Id))
        {
            if (calendar.Id.Length is 0 or > 512 || calendar.TimeZone?.Length > 100)
            {
                throw Error(IntegrationErrorCategory.InvalidProviderResponse);
            }

            if (!known.Remove(calendar.Id, out var resource))
            {
                resource = new ExternalResource { Id = Guid.NewGuid(), ConnectionId = connectionId, ExternalResourceId = calendar.Id };
                database.ExternalResources.Add(resource);
            }

            resource.DisplayName = calendar.DisplayName.Length > 255 ? calendar.DisplayName[..255] : calendar.DisplayName;
            resource.TimeZone = calendar.TimeZone;
            resource.AccessRole = calendar.AccessRole;
            resource.IsPrimary = calendar.IsPrimary;
            resource.SupportedCapabilities = calendar.Capabilities?.Select(flag => flag.ToString()).Order().ToArray() ?? [];
            resource.IsDeletedUpstream = false;
            resource.UpdatedAt = now;
        }

        foreach (var resource in known.Values)
        {
            resource.IsDeletedUpstream = true;
            resource.UpdatedAt = now;
        }
    }

    private async Task<IntegrationConnection> CreateAsync(IQueryable<IntegrationConnection> owned, Guid owner,
        IIntegrationProvider provider, ProviderAuthorization authorization, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var active = owned.Where(row => row.Status != ConnectionStatus.Disconnected);
        if (await active.CountAsync(cancellationToken) >= settings.Value.ConnectionLimit
            || await active.AnyAsync(row => row.ProviderKey == provider.Descriptor.ProviderKey
                && row.ExternalAccountId == authorization.ExternalAccountId, cancellationToken))
        {
            throw Error(IntegrationErrorCategory.Conflict);
        }

        var connection = new IntegrationConnection
        {
            Id = Guid.NewGuid(),
            OwnerAccountId = owner,
            ProviderKey = provider.Descriptor.ProviderKey,
            Category = provider.Descriptor.Category,
            ExternalAccountId = authorization.ExternalAccountId,
            CreatedAt = now
        };
        database.IntegrationConnections.Add(connection);
        return connection;
    }

    private static IntegrationException Error(IntegrationErrorCategory error) => new(new(error));
}
