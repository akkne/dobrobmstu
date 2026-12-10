using System.Net;
using System.Net.Http.Json;
using Messenger.Http;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace Messenger.Unit.Tests;

public sealed class SsoSessionTests
{
    [Theory]
    [InlineData(null, "cookie-access")]
    [InlineData("Bearer explicit-access", "explicit-access")]
    public async Task Authenticate_WithCookieOrBearer_UsesVerifiedProfile(string? authorization, string expectedToken)
    {
        var actor = Guid.NewGuid();
        var http = new DefaultHttpContext();
        http.Request.Headers.Cookie = "__Host-sso=cookie-access; unrelated=private";
        http.Request.Headers["X-User-Id"] = Guid.NewGuid().ToString();
        if (authorization != null) http.Request.Headers.Authorization = authorization;
        using var client = Client(request =>
        {
            Assert.Equal("/api/v1/users/me", request.RequestUri!.AbsolutePath);
            Assert.Equal($"Bearer {expectedToken}", request.Headers.Authorization?.ToString());
            Assert.False(request.Headers.Contains("Cookie"));
            Assert.False(request.Headers.Contains("X-User-Id"));
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(new { id = actor }) };
        });

        Assert.Equal(actor.ToString(), await new SsoSession(client).AuthenticateAsync(http.Request, default));
    }

    [Theory]
    [InlineData(401, 401)]
    [InlineData(403, 403)]
    [InlineData(500, 503)]
    public async Task Authenticate_WhenSsoRejects_DeniesRead(int upstream, int expected)
    {
        var http = new DefaultHttpContext();
        http.Request.Headers.Authorization = "Bearer access";
        using var client = Client(_ => new HttpResponseMessage((HttpStatusCode)upstream));
        var error = await Assert.ThrowsAsync<SessionFailure>(() => new SsoSession(client).AuthenticateAsync(http.Request, default));
        Assert.Equal(expected, error.StatusCode);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("Basic credentials")]
    public async Task Authenticate_WithoutBearerOrCookie_DeniesReadLocally(string? authorization)
    {
        var http = new DefaultHttpContext();
        if (authorization != null) http.Request.Headers.Authorization = authorization;
        using var client = Client(_ => throw new InvalidOperationException("Unexpected SSO request"));
        var error = await Assert.ThrowsAsync<SessionFailure>(() => new SsoSession(client).AuthenticateAsync(http.Request, default));
        Assert.Equal(401, error.StatusCode);
    }

    private static HttpClient Client(Func<HttpRequestMessage, HttpResponseMessage> respond) =>
        new(new MockSsoHandler(respond)) { BaseAddress = new Uri("http://sso") };
}
