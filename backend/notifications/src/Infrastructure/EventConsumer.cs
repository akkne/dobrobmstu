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
        consumer.Subscribe("notifications.events.v1");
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
                StudyEvent? message = null;
                try
                {
                    if (record.Message.Value != null)
                        message = JsonSerializer.Deserialize<StudyEvent>(record.Message.Value, Json);
                }
                catch (JsonException) { }
                if (message?.IsValid() == true)
                {
                    while (true)
                    {
                        try
                        {
                            await using var scope = scopes.CreateAsyncScope();
                            await scope.ServiceProvider.GetRequiredService<Inbox>().ReceiveAsync(message, ct);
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
}
