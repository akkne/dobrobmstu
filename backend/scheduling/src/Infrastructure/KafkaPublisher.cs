using Confluent.Kafka;

namespace Scheduling.Infrastructure;

public sealed class KafkaPublisher(IServiceScopeFactory scopes, ILogger<KafkaPublisher> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                if (await scope.ServiceProvider.GetRequiredService<OutboxDispatcher>().SendNextAsync(stoppingToken)) continue;
            }
            catch (Exception ex) when (ex is KafkaException || DatabaseErrors.IsUnavailable(ex))
            {
                log.LogWarning("Outbox publication will retry ({Category})", ex.GetType().Name);
            }
            await Task.Delay(TimeSpan.FromSeconds(1), stoppingToken);
        }
    }
}
