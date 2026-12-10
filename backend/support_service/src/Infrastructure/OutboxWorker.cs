using System.Text.Json;
using Confluent.Kafka;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace SupportService.Infrastructure;

internal sealed class OutboxWorker(IServiceScopeFactory scopes, IOptions<SupportOptions> options,
    TimeProvider clock, ILogger<OutboxWorker> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var producer = new ProducerBuilder<string, string>(new ProducerConfig
        {
            BootstrapServers = options.Value.Kafka,
            EnableIdempotence = true,
            AllowAutoCreateTopics = false,
            MessageTimeoutMs = 10_000
        }).Build();

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                if (await PublishAsync(producer, stoppingToken)) continue;
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                log.LogWarning("Support outbox will retry ({Failure})", ex.GetType().Name);
            }
            await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
        }
    }

    private async Task<bool> PublishAsync(IProducer<string, string> producer, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SupportDb>();
        var now = clock.GetUtcNow();
        var message = await db.Outbox.AsNoTracking().Where(x => x.AvailableAt <= now)
            .OrderBy(x => x.AvailableAt).ThenBy(x => x.Id).FirstOrDefaultAsync(ct);
        if (message is null) return false;

        await producer.ProduceAsync(message.Topic, new Message<string, string>
        {
            Key = message.TicketId.ToString(),
            Value = JsonSerializer.Serialize(new BrokerMessage(message.Id, message.Attempt), JsonSerializerOptions.Web)
        }, ct);
        await db.Outbox.Where(x => x.Id == message.Id).ExecuteDeleteAsync(ct);
        return true;
    }
}
