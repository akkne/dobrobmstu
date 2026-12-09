using Confluent.Kafka;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace PersonalPlanner;

public sealed class OutboxPublisher(IServiceScopeFactory scopes, IConfiguration config, TimeProvider clock, ILogger<OutboxPublisher> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var producer = new ProducerBuilder<string, string>(new ProducerConfig
        {
            BootstrapServers = config["Kafka:BootstrapServers"],
            EnableIdempotence = true,
            Acks = Acks.All,
            MessageTimeoutMs = 5000
        }).Build();
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<PlannerDb>();
                if (await db.Outbox.AnyAsync(m => m.PublishedAt == null, stoppingToken))
                {
                    await using var tx = await db.Database.BeginTransactionAsync(stoppingToken);
                    await db.Gates.Where(g => g.Id == 2).ExecuteUpdateAsync(set => set.SetProperty(g => g.Counter, g => g.Counter + 1), stoppingToken);
                    var batch = await db.Outbox.Where(m => m.PublishedAt == null).OrderBy(m => m.Sequence).Take(32).ToListAsync(stoppingToken);
                    foreach (var m in batch)
                    {
                        await producer.ProduceAsync("planner.events.v1", new Message<string, string> { Key = m.PartitionKey, Value = m.Envelope }, stoppingToken);
                        m.PublishedAt = clock.GetUtcNow();
                    }
                    await db.SaveChangesAsync(stoppingToken);
                    await tx.CommitAsync(stoppingToken);
                    continue;
                }
            }
            catch (Exception e) when (e is KafkaException or NpgsqlException or DbUpdateException)
            {
                log.LogWarning("Outbox publication deferred ({Category})", e.GetType().Name);
            }
            await Task.Delay(TimeSpan.FromSeconds(1), clock, stoppingToken);
        }
    }
}
