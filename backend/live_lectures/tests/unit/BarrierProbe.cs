using System.Net;
using System.Text.Json;

namespace LiveLectures.Tests;

public sealed class BarrierProbe(HttpStatusCode responseCode) : HttpMessageHandler, IHttpClientFactory
{
    public HttpMethod? Method { get; private set; }
    public Uri? Uri { get; private set; }
    public string? Key { get; private set; }
    public JsonElement Payload { get; private set; }

    public HttpClient CreateClient(string name) => new(this, disposeHandler: false);

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        Method = request.Method;
        Uri = request.RequestUri;
        Key = request.Headers.GetValues("X-Chat-Service-Key").Single();
        Payload = JsonSerializer.Deserialize<JsonElement>(await request.Content!.ReadAsStringAsync(cancellationToken));
        return new HttpResponseMessage(responseCode);
    }
}
