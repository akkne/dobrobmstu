using System.Text.Json;
using Confluent.Kafka;
using Microsoft.Extensions.Options;

namespace ApiGateway.Messenger;

internal sealed class KafkaCommandPublisher(IOptions<MessengerOptions> options) : ICommandPublisher, IDisposable
{
    private readonly IProducer<string, string> _producer = new ProducerBuilder<string, string>(new ProducerConfig
    {
        BootstrapServers = options.Value.BootstrapServers,
        Acks = Acks.All,
        EnableIdempotence = true,
        MessageTimeoutMs = 5000
    }).Build();

    public async Task PublishAsync(MessengerCommand command, CancellationToken cancellationToken)
    {
        var record = new Message<string, string>
        {
            Key = command.ConversationId.ToString(),
            Value = JsonSerializer.Serialize(command, JsonSerializerOptions.Web)
        };
        try
        {
            await _producer.ProduceAsync("messenger.commands.v1", record, cancellationToken);
        }
        catch (KafkaException)
        {
            throw MessengerFailure.BrokerUnavailable();
        }
    }

    public void Dispose() => _producer.Dispose();
}
