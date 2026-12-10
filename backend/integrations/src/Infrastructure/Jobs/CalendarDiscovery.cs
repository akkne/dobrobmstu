using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Configuration;
using Integrations.Domain;
using Integrations.Infrastructure.Security;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;

namespace Integrations.Infrastructure.Jobs;

internal sealed class CalendarDiscovery(IntegrationsDatabase database, ProviderRegistry providers, ProviderAvailability availability,
    CredentialManager credentials, ConnectionAuthorizationStore resources, TimeProvider timeProvider)
{
    internal async Task RunAsync(IntegrationSyncJob job, CancellationToken cancellationToken)
    {
        var connection = await database.IntegrationConnections.SingleOrDefaultAsync(row => row.Id == job.ConnectionId
            && row.OwnerAccountId == job.OwnerAccountId && row.Status == ConnectionStatus.Connected, cancellationToken)
            ?? throw new OperationCanceledException("Connection no longer active.");
        var provider = providers.Find(connection.ProviderKey);
        if (provider is not ICalendarListProvider list || !availability.IsEnabled(provider))
        {
            throw new IntegrationException(new(IntegrationErrorCategory.ProviderUnavailable));
        }
        var decrypted = await credentials.GetAsync(connection, provider, cancellationToken);
        var calendars = new List<ExternalCalendar>();
        var pages = new HashSet<string>(StringComparer.Ordinal);
        string? cursor = null;
        do
        {
            var page = await list.ListCalendarsAsync(decrypted, cursor, cancellationToken);
            calendars.AddRange(page.Items);
            cursor = page.NextPageToken;
            if (calendars.Count > 10_000 || cursor is not null && !pages.Add(cursor))
            {
                throw new IntegrationException(new(IntegrationErrorCategory.InvalidProviderResponse));
            }
        }
        while (cursor is not null);

        var now = timeProvider.GetUtcNow();
        connection.LastHealthCheckAt = now;
        connection.LastErrorCode = null;
        await resources.UpdateResourcesAsync(connection.Id, calendars, now, cancellationToken);
        await database.SaveChangesAsync(cancellationToken);
    }
}
