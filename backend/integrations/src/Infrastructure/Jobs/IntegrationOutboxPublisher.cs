using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Configuration;
using Integrations.Infrastructure.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Integrations.Infrastructure.Jobs;

internal sealed class IntegrationOutboxPublisher(IServiceScopeFactory services, TimeProvider timeProvider,
    IOptions<IntegrationSettings> settings, ILogger<IntegrationOutboxPublisher> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (settings.Value.RunMode == "api")
        {
            return;
        }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var scope = services.CreateAsyncScope();
                var transport = scope.ServiceProvider.GetService<IIntegrationEventTransport>();
                if (transport is null)
                {
                    return;
                }

                var database = scope.ServiceProvider.GetRequiredService<IntegrationsDatabase>();
                if (await PublishNextAsync(database, transport, timeProvider, stoppingToken))
                {
                    continue;
                }
            }
            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
            {
                IntegrationTelemetry.OutboxErrors.Add(1);
                logger.LogWarning("Integration outbox publication delayed ({ErrorType}).", exception.GetType().Name);
            }

            await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
        }
    }

    internal static async Task<bool> PublishNextAsync(IntegrationsDatabase database, IIntegrationEventTransport transport,
        TimeProvider timeProvider, CancellationToken token)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(token);
        var pending = database.IntegrationOutboxMessages.Where(row => row.PublishedAt == null);
        var id = await pending.OrderBy(row => row.CreatedAt).ThenBy(row => row.Id).Select(row => (Guid?)row.Id).FirstOrDefaultAsync(token);
        if (id is null)
        {
            return false;
        }

        var candidate = pending.Where(row => row.Id == id);
        // Keep the row locked until the broker confirms delivery.
        var claimed = await candidate.ExecuteUpdateAsync(setters => setters.SetProperty(row => row.PublishedAt, row => row.PublishedAt), token);
        if (claimed == 0)
        {
            return true;
        }

        var message = await candidate.AsNoTracking().SingleAsync(token);
        var key = message.PartitionKey.ToString("D");
        await transport.SendAsync(message.Topic, key, message.PayloadJson, token);
        await candidate.ExecuteUpdateAsync(setters => setters.SetProperty(row => row.PublishedAt, timeProvider.GetUtcNow()), token);
        await transaction.CommitAsync(token);
        IntegrationTelemetry.OutboxPublished.Add(1);
        return true;
    }
}
