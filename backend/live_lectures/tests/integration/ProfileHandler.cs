using System.Net;
using System.Net.Http.Json;

namespace LiveLectures.Tests;

public sealed class ProfileHandler : HttpMessageHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var credential = request.Headers.Authorization?.Parameter;
        if (credential == null && request.Headers.TryGetValues("Cookie", out var cookies))
            credential = cookies.Single().Split('=', 2).Last();
        var value = credential?.Split('.');
        return Task.FromResult(value?.Length == 2 && Guid.TryParse(value[1], out var user)
            ? new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(new LiveProfile(user, value[0], value[0], false)) }
            : new HttpResponseMessage(HttpStatusCode.Unauthorized));
    }
}
