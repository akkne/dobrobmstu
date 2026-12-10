using System.Text.Json;
using Confluent.Kafka;
using Confluent.Kafka.Admin;
using Integrations.Infrastructure.Jobs;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace Integrations.Integration.Tests;

public sealed class LiveKafkaTests
{
    [LiveKafkaFact]
    public async Task Outbox_WhenUsingKafka_ConsumesThePersistedEnvelope()
    {
        var broker = Environment.GetEnvironmentVariable("INTEGRATIONS_TEST_KAFKA")!;
        using var admin = new AdminClientBuilder(new AdminClientConfig { BootstrapServers = broker }).Build();
        try
        {
            await admin.CreateTopicsAsync([new TopicSpecification { Name = IntegrationOutbox.Topic, NumPartitions = 1, ReplicationFactor = 1 }],
                new CreateTopicsOptions { RequestTimeout = TimeSpan.FromSeconds(10) });
        }
        catch (CreateTopicsException exception) when (exception.Results.All(result => result.Error.Code == ErrorCode.TopicAlreadyExists))
        {
        }

        await using var test = new TestDatabase();
        await using var database = test.Open();
        await database.Database.MigrateAsync();
        var owner = Guid.NewGuid();
        new IntegrationOutbox(database, TimeProvider.System).Record(owner, "IntegrationCalendarEventChanged", Guid.NewGuid(), 1, null,
            new { syncConfigId = Guid.NewGuid() });
        await database.SaveChangesAsync();
        var id = await database.IntegrationOutboxMessages.Select(row => row.Id).SingleAsync();
        var settings = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Kafka:BootstrapServers"] = broker
        }).Build();

        using var transport = new KafkaIntegrationEventTransport(settings);
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(20));
        Assert.True(await IntegrationOutboxPublisher.PublishNextAsync(database, transport, TimeProvider.System, timeout.Token));

        using var consumer = new ConsumerBuilder<string, string>(new ConsumerConfig
        {
            BootstrapServers = broker,
            GroupId = $"integrations-test-{Guid.NewGuid():N}",
            AutoOffsetReset = AutoOffsetReset.Earliest,
            EnableAutoCommit = false
        }).Build();
        consumer.Subscribe(IntegrationOutbox.Topic);
        string? consumedKey = null;
        while (consumedKey is null)
        {
            var message = consumer.Consume(timeout.Token).Message;
            using var json = JsonDocument.Parse(message.Value);
            if (json.RootElement.GetProperty("eventId").GetGuid() == id)
            {
                consumedKey = message.Key;
            }
        }
        Assert.Equal(owner.ToString("D"), consumedKey);
        Assert.NotNull(await database.IntegrationOutboxMessages.Select(row => row.PublishedAt).SingleAsync());
    }
}
