using Confluent.Kafka;

namespace Scheduling.Infrastructure;

public sealed class KafkaTransport(IProducer<string, string> producer) : IEventTransport
{
    public async Task SendAsync(string key, string json, CancellationToken ct) =>
        await producer.ProduceAsync("scheduling.events.v1", new Message<string, string> { Key = key, Value = json }, ct);
}
