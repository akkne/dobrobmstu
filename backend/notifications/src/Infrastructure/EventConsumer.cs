using System.Text.Json;
using Confluent.Kafka;
using Microsoft.Extensions.Options;
using Notifications.Domain;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Notifications.Infrastructure;

internal sealed class EventConsumer(IOptions<KafkaOptions> options, IServiceScopeFactory scopes,
    ILogger<EventConsumer> logger) : BackgroundService
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var consumer = new ConsumerBuilder<Ignore, byte[]>(new ConsumerConfig
        {
            BootstrapServers = options.Value.BootstrapServers,
            GroupId = "notifications-inbox-v1",
            EnableAutoCommit = false,
            AutoOffsetReset = AutoOffsetReset.Earliest
        }).Build();
        consumer.Subscribe(["notifications.events.v1", "notifications.telegram-results.v1"]);
        try
        {
            while (!ct.IsCancellationRequested)
            {
                ConsumeResult<Ignore, byte[]> record;
                try { record = consumer.Consume(ct); }
                catch (ConsumeException error) when (!error.Error.IsFatal)
                {
                    logger.LogWarning("Kafka consume failed: {Code}", error.Error.Code);
                    await Task.Delay(TimeSpan.FromSeconds(1), ct);
                    continue;
                }
                var handler = Parse(record);
                if (handler != null)
                {
                    while (true)
                    {
                        try
                        {
                            await using var scope = scopes.CreateAsyncScope();
                            await handler(scope.ServiceProvider.GetRequiredService<Inbox>(), ct);
                            break;
                        }
                        catch (Exception error) when (error.GetBaseException() is PostgresException { SqlState: "23505" or "40001" } ||
                            error is NpgsqlException { IsTransient: true } || error is DbUpdateException { InnerException: NpgsqlException { IsTransient: true } })
                        {
                            logger.LogWarning("Inbox retry at {Partition} offset {Offset}", record.Partition, record.Offset);
                            await Task.Delay(TimeSpan.FromSeconds(1), ct);
                        }
                    }
                }
                else
                    logger.LogWarning("Invalid event at {Partition} offset {Offset}", record.Partition, record.Offset);
                consumer.Commit(record);
            }
        }
        finally { consumer.Close(); }
    }
    private static Func<Inbox, CancellationToken, Task>? Parse(ConsumeResult<Ignore, byte[]> record)
    {
        if (record.Message.Value == null) return null;
        try
        {
            if (record.Topic == "notifications.telegram-results.v1")
            {
                var result = JsonSerializer.Deserialize<DeliveryResult>(record.Message.Value, Json);
                return result?.IsValid() == true ? (inbox, ct) => inbox.CompleteAsync(result, ct) : null;
            }
            var message = JsonSerializer.Deserialize<StudyEvent>(record.Message.Value, Json);
            return message?.IsValid() == true ? (inbox, ct) => inbox.ReceiveAsync(message, ct) : null;
        }
        catch (JsonException) { return null; }
    }

}
