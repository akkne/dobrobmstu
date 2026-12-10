using Integrations.Application;
using Integrations.Configuration;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Integrations.Infrastructure.Jobs;

internal sealed class IntegrationMaintenance(IServiceScopeFactory services, TimeProvider timeProvider,
    IOptions<IntegrationSettings> settings, ILogger<IntegrationMaintenance> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (settings.Value.RunMode == "api")
        {
            return;
        }

        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1), timeProvider);
        do
        {
            try
            {
                await using var scope = services.CreateAsyncScope();
                var database = scope.ServiceProvider.GetRequiredService<IntegrationsDatabase>();
                var now = timeProvider.GetUtcNow();
                await database.IntegrationCommandReceipts.Where(row => row.ExpiresAt < now).ExecuteDeleteAsync(stoppingToken);
                await database.IntegrationOAuthStates.Where(row => row.ExpiresAt < now).ExecuteDeleteAsync(stoppingToken);
                await database.IntegrationWebhookSubscriptions.Where(row => row.ExpiresAt < now.AddDays(-1))
                    .ExecuteDeleteAsync(stoppingToken);
                await database.IntegrationOutboxMessages.Where(row => row.PublishedAt < now.AddDays(-30))
                    .ExecuteDeleteAsync(stoppingToken);

                var waiting = database.IntegrationSyncJobs.Where(row => row.Status == JobStatuses.Pending || row.Status == JobStatuses.Retry);
                var oldest = await waiting.MinAsync(row => (DateTimeOffset?)row.CreatedAt, stoppingToken);
                var oldestOutbox = await database.IntegrationOutboxMessages.Where(row => row.PublishedAt == null)
                    .MinAsync(row => (DateTimeOffset?)row.CreatedAt, stoppingToken);
                IntegrationTelemetry.UpdateQueueSnapshot(await waiting.LongCountAsync(stoppingToken),
                    oldest is { } queued ? (now - queued).TotalSeconds : 0,
                    oldestOutbox is { } unpublished ? (now - unpublished).TotalSeconds : 0);
            }
            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning("Integration maintenance delayed ({ErrorType}).", exception.GetType().Name);
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
