using System.Net;
using System.Net.Http.Json;

namespace Routing.Tests;

internal sealed class SsoStub : HttpMessageHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var authorized = request.RequestUri?.AbsolutePath == "/api/v1/users/me" &&
            (request.Headers.Authorization?.Parameter == "routing-test-token" ||
             request.Headers.TryGetValues("Cookie", out var cookies) && cookies.Single() == "__Host-sso=test-cookie");
        var response = authorized
            ? new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(new { id = Guid.NewGuid() }) }
            : new HttpResponseMessage(HttpStatusCode.Unauthorized);
        return Task.FromResult(response);
    }
}
