using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Confluent.Kafka;
using StackExchange.Redis;
using Xunit;

namespace AcademicDirectory.Tests;

public sealed class LiveTransportTests
{
    [LiveTransportFact]
    public async Task Room_Update_PublishesBothVersionsAndReadsCurrentRedisCard()
    {
        await using var app = new TestApp(liveTransport: true);
        using var client = await app.StartAsync();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "admin");
        var id = Guid.NewGuid().ToString();
        var room = new { id, number = "204", building = "Main", capacity = 24 };
        (await client.PostAsJsonAsync("admin/academic/rooms", room)).EnsureSuccessStatusCode();
        (await client.GetAsync("directory/rooms/" + id)).EnsureSuccessStatusCode();
        (await client.PutAsJsonAsync("admin/academic/rooms/" + id, room with { number = "310" })).EnsureSuccessStatusCode();
        var card = await client.GetFromJsonAsync<JsonElement>("directory/rooms/" + id);
        Assert.Equal("310", card.GetProperty("number").GetString());

        using var redis = await ConnectionMultiplexer.ConnectAsync(Environment.GetEnvironmentVariable("ACADEMIC_DIRECTORY_TEST_REDIS")!);
        var cache = redis.GetDatabase();
        Assert.Contains("310", (await cache.StringGetAsync($"directory:room:{id}:2")).ToString());
        var ttl = await cache.KeyTimeToLiveAsync($"directory:room:{id}:2");
        Assert.InRange(ttl!.Value.TotalSeconds, 0.01, 30);

        using var consumer = new ConsumerBuilder<string, string>(new ConsumerConfig
        {
            BootstrapServers = Environment.GetEnvironmentVariable("ACADEMIC_DIRECTORY_TEST_KAFKA"),
            GroupId = $"directory-test-{id}",
            AutoOffsetReset = AutoOffsetReset.Earliest,
            EnableAutoCommit = false
        }).Build();
        consumer.Subscribe("academic-directory.events.v1");
        var versions = new List<int>();
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(45));
        while (versions.Count < 2)
        {
            var message = consumer.Consume(deadline.Token);
            if (message.Message.Key != $"room/{id}") continue;
            using var json = JsonDocument.Parse(message.Message.Value);
            versions.Add(json.RootElement.GetProperty("entityVersion").GetInt32());
        }
        Assert.Equal(new[] { 1, 2 }, versions);
        consumer.Close();
    }
}
