using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace AiContext.Tests;

internal sealed class PeerHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        Assert.False(request.Headers.Contains("X-Context-Key"));
        Assert.False(request.Headers.Contains("X-User-Id"));
        if (request.RequestUri!.Host != "elastic")
        {
            Assert.Equal("Bearer example", request.Headers.Authorization?.ToString());
            Assert.Equal("__Host-sso=example", Assert.Single(request.Headers.GetValues("Cookie")));
        }
        else
        {
            Assert.Null(request.Headers.Authorization);
            Assert.False(request.Headers.Contains("Cookie"));
        }
        return Task.FromResult(respond(request));
    }

    public static HttpResponseMessage Json(object body) => new(HttpStatusCode.OK) { Content = JsonContent.Create(body) };
}
