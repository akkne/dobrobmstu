using System.Text.Json;
using Integrations.Application.Abstractions;
using Integrations.Infrastructure.Jobs;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace Integrations.Integration.Tests;

public sealed class OutboxTests
{
    [Fact]
    public async Task Outbox_WhenBrokerFails_RetryUsesTheSameEventId()
    {
        await using var test = new TestDatabase();
        await using var database = test.Open();
        await database.Database.MigrateAsync();
        var time = TimeProvider.System;
        var owner = Guid.NewGuid();
        new IntegrationOutbox(database, time).Record(owner, "IntegrationCalendarEventChanged", Guid.NewGuid(), 1, null,
            new { syncConfigId = Guid.NewGuid() });
        await database.SaveChangesAsync();

        var transport = new TestTransport { Fail = true };
        await Assert.ThrowsAsync<HttpRequestException>(() =>
            IntegrationOutboxPublisher.PublishNextAsync(database, transport, time, CancellationToken.None));
        Assert.Null(await database.IntegrationOutboxMessages.Select(row => row.PublishedAt).SingleAsync());

        transport.Fail = false;
        Assert.True(await IntegrationOutboxPublisher.PublishNextAsync(database, transport, time, CancellationToken.None));
        Assert.False(await IntegrationOutboxPublisher.PublishNextAsync(database, transport, time, CancellationToken.None));
        Assert.Equal(2, transport.Deliveries.Count);
        Assert.Equal(transport.Deliveries[0], transport.Deliveries[1]);
        using var content = JsonDocument.Parse(transport.Deliveries[1]);
        Assert.Equal(await database.IntegrationOutboxMessages.Select(row => row.Id).SingleAsync(),
            content.RootElement.GetProperty("eventId").GetGuid());
    }

    private sealed class TestTransport : IIntegrationEventTransport
    {
        public bool Fail { get; set; }
        public List<string> Deliveries { get; } = [];

        public Task SendAsync(string topic, string key, string json, CancellationToken cancellationToken)
        {
            Assert.Equal("integrations.events.v1", topic);
            Assert.True(Guid.TryParse(key, out _));
            Deliveries.Add(json);
            return Fail ? Task.FromException(new HttpRequestException()) : Task.CompletedTask;
        }
    }
}
