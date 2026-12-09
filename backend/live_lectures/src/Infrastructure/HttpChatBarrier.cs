using System.Net;

namespace LiveLectures;

public sealed class HttpChatBarrier(IHttpClientFactory clients, ChatControlSettings settings) : IChatBarrier
{
    public async Task ApplyAsync(Guid roomId, long revision, bool closed, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Put, new Uri(settings.Origin, $"/internal/chat-rooms/{roomId:D}/barrier"))
        {
            Content = JsonContent.Create(new { revision, closed })
        };
        request.Headers.Add(ChatControlSettings.Header, settings.Key);
        using var client = clients.CreateClient(nameof(HttpChatBarrier));
        using var response = await client.SendAsync(request, cancellationToken);
        if (response.StatusCode != HttpStatusCode.NoContent) throw new LiveException(503, "chat_unavailable");
    }
}
