using Confluent.Kafka;

namespace AiContext.Events;

public sealed class KafkaWorker(IServiceScopeFactory scopes, IConfiguration config, TimeProvider clock, ILogger<KafkaWorker> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var options = new ConsumerConfig
        {
            BootstrapServers = config["Kafka:BootstrapServers"],
            GroupId = "ai-context-v1",
            AutoOffsetReset = AutoOffsetReset.Earliest,
            EnableAutoCommit = false,
            EnableAutoOffsetStore = false,
            AllowAutoCreateTopics = false,
            CoordinatorQueryIntervalMs = 10000
        };
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var consumer = new ConsumerBuilder<byte[], byte[]>(options).Build();
                consumer.Subscribe(Streams.Topics.Keys);
                long? lastAssignment = null;
                var reconnect = false;
                try
                {
                    while (!stoppingToken.IsCancellationRequested)
                    {
                        var record = consumer.Consume(TimeSpan.FromSeconds(1));
                        if (record == null)
                        {
                            if (consumer.Assignment.Count != 0) lastAssignment = clock.GetTimestamp();
                            else if (lastAssignment is long last && clock.GetElapsedTime(last) >= TimeSpan.FromSeconds(15))
                            {
                                log.LogWarning("Kafka partitions remained unassigned; resuming from committed offsets");
                                reconnect = true;
                                break;
                            }
                            continue;
                        }

                        lastAssignment = clock.GetTimestamp();
                        await using var scope = scopes.CreateAsyncScope();
                        await scope.ServiceProvider.GetRequiredService<IEventSink>().StoreAsync(new(record.Topic, record.Partition.Value,
                            record.Offset.Value, record.Message.Key, record.Message.Value), stoppingToken);
                        consumer.Commit(record);
                    }
                }
                finally
                {
                    if (!reconnect) consumer.Close();
                }
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                log.LogWarning("Kafka delivery interrupted ({Failure}); resuming from committed offset", ex.GetType().Name);
                await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
            }
        }
    }
}
