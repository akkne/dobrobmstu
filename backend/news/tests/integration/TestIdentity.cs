using System.Net;
using System.Net.Http.Json;

namespace News.Tests.Integration;

internal sealed class TestIdentity : HttpMessageHandler
{
    internal static readonly Guid AdminId = Guid.Parse("185ef7e0-8d86-4bfc-b50a-53e615f165fc");

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (request.RequestUri?.AbsolutePath != "/api/v1/users/me")
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.NotFound));

        var role = request.Headers.Authorization?.Parameter;
        if (role == "offline")
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));
        if (role == "revoked")
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.Unauthorized));

        if (role is null && request.Headers.TryGetValues("Cookie", out var cookies) &&
            cookies.Single() == "__Host-sso=admin")
            role = "admin";

        return Task.FromResult(role is "admin" or "teacher" or "student"
            ? new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = JsonContent.Create(new { id = AdminId, role, disabled = false, displayName = "Editor" })
            }
            : new HttpResponseMessage(HttpStatusCode.Unauthorized));
    }
}
