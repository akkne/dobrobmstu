using Microsoft.Extensions.Options;
using Confluent.Kafka;

namespace AcademicDirectory.Infrastructure;

public sealed class KafkaTransport(IOptions<DirectorySettings> settings) : IEventTransport, IDisposable
{
    private readonly IProducer<string, string> _producer = new ProducerBuilder<string, string>(new ProducerConfig
    {
        BootstrapServers = settings.Value.BootstrapServers,
        EnableIdempotence = true,
        Acks = Acks.All,
        MessageTimeoutMs = 5000
    }).Build();

    public async Task SendAsync(string key, string json, CancellationToken ct) =>
        await _producer.ProduceAsync("academic-directory.events.v1", new Message<string, string> { Key = key, Value = json }, ct);

    public void Dispose() => _producer.Dispose();
}
