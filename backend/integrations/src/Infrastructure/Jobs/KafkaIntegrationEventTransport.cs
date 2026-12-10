using Confluent.Kafka;
using Integrations.Application.Abstractions;

namespace Integrations.Infrastructure.Jobs;

internal sealed class KafkaIntegrationEventTransport(IConfiguration configuration) : IIntegrationEventTransport, IDisposable
{
    private readonly IProducer<string, string> _producer = new ProducerBuilder<string, string>(new ProducerConfig
    {
        BootstrapServers = configuration["Kafka:BootstrapServers"],
        EnableIdempotence = true,
        Acks = Acks.All,
        MessageTimeoutMs = 5000
    }).SetLogHandler((_, _) => { }).Build();

    public async Task SendAsync(string topic, string key, string json, CancellationToken cancellationToken)
    {
        await _producer.ProduceAsync(topic, new Message<string, string> { Key = key, Value = json }, cancellationToken);
    }

    public void Dispose() => _producer.Dispose();
}
