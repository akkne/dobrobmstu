using Confluent.Kafka;
using Messenger.Configuration;
using Messenger.Domain;
using Microsoft.Extensions.Options;
using MongoDB.Driver;

namespace Messenger.Messaging;

internal sealed class CommandWorker(
    IOptions<MessengerOptions> options, IMessengerStore store, ConversationSignals signals, ILogger<CommandWorker> logger) : BackgroundService
{
    public override async Task StartAsync(CancellationToken cancellationToken)
    {
        await store.InitializeAsync(cancellationToken);
        await base.StartAsync(cancellationToken);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var config = new ConsumerConfig
        {
            BootstrapServers = options.Value.BootstrapServers,
            GroupId = options.Value.GroupId,
            AllowAutoCreateTopics = false,
            AutoOffsetReset = AutoOffsetReset.Earliest,
            EnableAutoCommit = false,
            EnableAutoOffsetStore = false
        };
        while (!stoppingToken.IsCancellationRequested)
        {
            using var consumer = new ConsumerBuilder<Ignore, byte[]>(config).Build();
            consumer.Subscribe(options.Value.Topic);
            try
            {
                while (!stoppingToken.IsCancellationRequested)
                {
                    var record = consumer.Consume(stoppingToken);
                    var command = CommandReader.Read(record.Message.Value);
                    if (command is null)
                    {
                        logger.LogWarning("Malformed command at {Partition} offset {Offset}", record.Partition, record.Offset);
                    }
                    else
                    {
                        var members = await store.ApplyAsync(command, stoppingToken);
                        await signals.PublishAsync(members, stoppingToken);
                    }
                    consumer.Commit(record);
                }
            }
            catch (Exception error) when (error is MongoException or TimeoutException or KafkaException { Error.IsFatal: false })
            {
                // Rejoin from the last confirmed offset, including after a lost commit response or a rebalance.
                logger.LogWarning("Restarting command consumption after {ErrorType}", error.GetType().Name);
            }
            finally
            {
                consumer.Close();
            }
            await Task.Delay(TimeSpan.FromSeconds(1), stoppingToken);
        }
    }

}
