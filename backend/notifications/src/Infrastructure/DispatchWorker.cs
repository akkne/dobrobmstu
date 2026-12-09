using System.Text.Json;
using Confluent.Kafka;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Notifications.Infrastructure;

internal sealed class DispatchWorker(IOptions<KafkaOptions> options, IServiceScopeFactory scopes,
    TimeProvider clock, ILogger<DispatchWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var producer = new ProducerBuilder<string, string>(new ProducerConfig
        {
            BootstrapServers = options.Value.BootstrapServers,
            EnableIdempotence = true
        }).Build();
        while (!ct.IsCancellationRequested)
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<NotificationDatabase>();
            var now = clock.GetUtcNow();
            var due = db.Notices.Where(n => n.ExpiresAt > now && n.NextAttempt <= now &&
                (n.State == "pending" || n.State == "queued" || n.State == "sending"));
            var ids = await due.OrderBy(n => n.NextAttempt).Select(n => n.Id).Take(100).ToListAsync(ct);
            foreach (var id in ids)
            {
                var attempt = Guid.NewGuid();
                var changed = await due.Where(n => n.Id == id).ExecuteUpdateAsync(set => set
                    .SetProperty(n => n.State, "queued").SetProperty(n => n.Attempt, attempt)
                    .SetProperty(n => n.NextAttempt, now.AddMinutes(5)), ct);
                if (changed == 0) continue;
                try
                {
                    await producer.ProduceAsync("notifications.telegram.v1", new()
                    {
                        Key = id.ToString(),
                        Value = JsonSerializer.Serialize(new { id, attempt })
                    }, ct);
                }
                catch (ProduceException<string, string> error)
                {
                    logger.LogWarning("Delivery enqueue failed for {Notice}: {Code}", id, error.Error.Code);
                }
            }
            if (ids.Count < 100) await Task.Delay(TimeSpan.FromSeconds(1), ct);
        }
    }
}
