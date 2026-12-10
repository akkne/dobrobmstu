using Integrations.Application.Abstractions;
using Integrations.Infrastructure.Security;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Configuration;

internal static class ServiceCommands
{
    internal static async Task MigrateAsync()
    {
        await using var database = new DesignTimeDatabaseFactory().CreateDbContext([]);
        await database.Database.MigrateAsync();
    }

    internal static async Task RotateKeysAsync(IMasterKeyProvider keys, CancellationToken cancellationToken)
    {
        await using var database = new DesignTimeDatabaseFactory().CreateDbContext([]);
        var protector = new CredentialProtector(new AesGcmEnvelopeProtector(keys), TimeProvider.System);
        var cursor = Guid.Empty;
        while (true)
        {
            var rows = await database.IntegrationCredentials.AsNoTracking()
                .Where(row => row.MasterKeyId != keys.ActiveKeyId && row.ConnectionId.CompareTo(cursor) > 0)
                .OrderBy(row => row.ConnectionId).Take(100).ToListAsync(cancellationToken);
            if (rows.Count == 0)
            {
                return;
            }

            foreach (var row in rows)
            {
                cursor = row.ConnectionId;
                var connection = await database.IntegrationConnections.AsNoTracking()
                    .SingleOrDefaultAsync(connection => connection.Id == row.ConnectionId, cancellationToken);
                if (connection is null)
                {
                    continue;
                }

                var oldKeyId = row.MasterKeyId;
                protector.Rewrap(connection, row);
                await database.IntegrationCredentials
                    .Where(current => current.ConnectionId == row.ConnectionId && current.Version == row.Version
                        && current.MasterKeyId == oldKeyId)
                    .ExecuteUpdateAsync(update => update
                        .SetProperty(current => current.MasterKeyId, row.MasterKeyId)
                        .SetProperty(current => current.EncryptedDek, row.EncryptedDek)
                        .SetProperty(current => current.DekNonce, row.DekNonce)
                        .SetProperty(current => current.RotatedAt, row.RotatedAt), cancellationToken);
            }
        }
    }
}
