using AiContext.Library;
using Confluent.Kafka;
using LibraryService.Storage;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace LibraryService.Events;

internal sealed class OutboxPublisher(IServiceScopeFactory scopes, IProducer<string, string> producer, TimeProvider clock,
    ILogger<OutboxPublisher> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                if (await PublishAsync(scope.ServiceProvider.GetRequiredService<LibraryDb>(), stoppingToken)) continue;
            }
            catch (Exception ex) when (ex is KafkaException or NpgsqlException or DbUpdateException)
            {
                log.LogWarning("Catalog outbox publication deferred ({Failure})", ex.GetType().Name);
            }
            await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
        }
    }

    private async Task<bool> PublishAsync(LibraryDb db, CancellationToken ct)
    {
        var pending = db.Outbox.Where(x => x.PublishedAt == null);
        if (!await pending.AnyAsync(ct)) return false;
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.LockAsync(CatalogGate.Publisher, ct);
        var item = await pending.Where(x => !pending.Any(older => older.BookId == x.BookId && older.Version < x.Version))
            .OrderBy(x => x.Sequence).FirstOrDefaultAsync(ct);
        if (item == null) return false;

        var delivery = await producer.ProduceAsync(LibraryRecordRules.Topic, new()
        {
            Key = $"{LibraryRecordRules.EntityType}/{item.BookId}",
            Value = item.Payload
        }, ct);
        if (delivery.Status != PersistenceStatus.Persisted)
            throw new KafkaException(ErrorCode.Local_MsgTimedOut);
        item.PublishedAt = clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        log.LogInformation("Catalog event {EventId} for {BookId} version {Version} published at {TopicPartitionOffset} after {DelaySeconds:F2}s",
            item.EventId, item.BookId, item.Version, delivery.TopicPartitionOffset, (item.PublishedAt.Value - item.OccurredAt).TotalSeconds);
        return true;
    }
}
