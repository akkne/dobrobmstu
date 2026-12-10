using Confluent.Kafka;

namespace AcademicDirectory.Infrastructure;

public sealed class OutboxPublisher(IServiceScopeFactory scopes, TimeProvider time, ILogger<OutboxPublisher> logger) : BackgroundService
{
    public static async Task<bool> PublishNextAsync(DirectoryDb db, IEventTransport transport, TimeProvider time, CancellationToken ct)
    {
        var pending = db.Outbox.Where(x => x.PublishedAt == null);
        if (!await pending.AnyAsync(ct)) return false;
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // Updating the singleton row serializes dispatch across process replicas until broker acknowledgement.
        await db.PublisherLocks.Where(x => x.Id == 1).ExecuteUpdateAsync(s => s.SetProperty(x => x.Owner, Guid.NewGuid()), ct);
        var item = await pending.Where(x => !pending.Any(older => older.EntityType == x.EntityType &&
            older.EntityId == x.EntityId && older.EntityVersion < x.EntityVersion))
            .OrderBy(x => x.OccurredAt).ThenBy(x => x.Id).FirstOrDefaultAsync(ct);
        if (item == null) return false;
        var topic = item.EntityType == EventJournal.GradeNotification ? "notifications.events.v1" : "academic-directory.events.v1";
        await transport.SendAsync(topic, $"{item.EntityType}/{item.EntityId}", item.Envelope, ct);
        db.Entry(item).CurrentValues.SetValues(item with { PublishedAt = time.GetUtcNow() });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return true;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                if (await PublishNextAsync(scope.ServiceProvider.GetRequiredService<DirectoryDb>(),
                    scope.ServiceProvider.GetRequiredService<IEventTransport>(), time, stoppingToken)) continue;
            }
            catch (Exception ex) when (ex is KafkaException || DatabaseFailures.IsUnavailable(ex))
            {
                logger.LogWarning("Outbox publication deferred ({Failure})", ex.GetType().Name);
            }
            await Task.Delay(TimeSpan.FromSeconds(1), stoppingToken);
        }
    }
}
