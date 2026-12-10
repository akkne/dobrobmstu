using Confluent.Kafka;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Notifications;

internal sealed class NotificationProbeConsumer(
    IOptions<KafkaOptions> options, ILogger<NotificationProbeConsumer> logger) : BackgroundService
{
    private const string Topic = "notifications.probe";

    protected override Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var config = new ConsumerConfig
        {
            BootstrapServers = options.Value.BootstrapServers,
            GroupId = "notifications-probe",
            AutoOffsetReset = AutoOffsetReset.Earliest,
            AllowAutoCreateTopics = false,
            EnableAutoOffsetStore = false
        };

        using var consumer = new ConsumerBuilder<Ignore, Ignore>(config).Build();
        consumer.Subscribe(Topic);
        try
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                try
                {
                    var record = consumer.Consume(stoppingToken);
                    logger.LogInformation("Received probe at {Topic}[{Partition}] offset {Offset}",
                        record.Topic, record.Partition.Value, record.Offset.Value);
                    consumer.StoreOffset(record);
                }
                catch (ConsumeException error) when (!error.Error.IsFatal)
                {
                    logger.LogWarning("Kafka consume error {Code}", error.Error.Code);
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
        finally
        {
            consumer.Close();
        }
        return Task.CompletedTask;
    }
}
