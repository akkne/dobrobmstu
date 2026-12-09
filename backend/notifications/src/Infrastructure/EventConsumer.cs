using System.Text.Json;
using Confluent.Kafka;
using Microsoft.Extensions.Options;
using Notifications.Domain;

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
                var record = consumer.Consume(ct);
                StudyEvent? message = null;
                try
                {
                    if (record.Message.Value != null)
                        message = JsonSerializer.Deserialize<StudyEvent>(record.Message.Value, Json);
                }
                catch (JsonException) { }
                if (message?.IsValid() == true)
                {
                    await using var scope = scopes.CreateAsyncScope();
                    await scope.ServiceProvider.GetRequiredService<Inbox>().ReceiveAsync(message, ct);
                }
                else
                    logger.LogWarning("Invalid event at {Partition} offset {Offset}", record.Partition, record.Offset);
                consumer.Commit(record);
            }
        }
        finally { consumer.Close(); }
    }
}
