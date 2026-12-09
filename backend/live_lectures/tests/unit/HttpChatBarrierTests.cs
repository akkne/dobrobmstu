using System.Net;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace LiveLectures.Tests;

public sealed class HttpChatBarrierTests
{
    [Theory]
    [InlineData(HttpStatusCode.NoContent)]
    [InlineData(HttpStatusCode.OK)]
    [InlineData(HttpStatusCode.ServiceUnavailable)]
    public async Task Apply_WhenCallingChat_RequiresConfirmedEmptyResponse(HttpStatusCode status)
    {
        using var probe = new BarrierProbe(status);
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["CHAT_SERVICE_ORIGIN"] = "http://chat:8080",
            ["CHAT_SERVICE_KEY"] = "local-contract-key"
        }).Build();
        var barrier = new HttpChatBarrier(probe, new ChatControlSettings(config));
        var roomId = Guid.NewGuid();
        var work = barrier.ApplyAsync(roomId, 17, true, CancellationToken.None);
        if (status == HttpStatusCode.NoContent) await work;
        else Assert.Equal("chat_unavailable", (await Assert.ThrowsAsync<LiveException>(() => work)).Code);
        Assert.Equal(HttpMethod.Put, probe.Method);
        Assert.Equal($"http://chat:8080/internal/chat-rooms/{roomId}/barrier", probe.Uri!.AbsoluteUri);
        Assert.Equal("local-contract-key", probe.Key);
        Assert.Equal(17, probe.Payload.GetProperty("revision").GetInt64());
        Assert.True(probe.Payload.GetProperty("closed").GetBoolean());
    }
}
