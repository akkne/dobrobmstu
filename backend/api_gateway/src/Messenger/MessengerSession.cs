using System.Net;
using System.Text.Json;

namespace ApiGateway.Messenger;

internal sealed class MessengerSession(HttpClient client)
{
    internal async Task<Guid> IdentifyAsync(HttpContext http)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/users/me");
        if (http.Request.Headers.Authorization is { Count: > 0 } auth)
        {
            if (auth.Count != 1) throw MessengerFailure.Unauthorized();
            request.Headers.TryAddWithoutValidation("Authorization", (string?)auth);
        }
        else if (http.Request.Cookies.TryGetValue("__Host-sso", out var cookie))
            request.Headers.TryAddWithoutValidation("Cookie", $"__Host-sso={Uri.EscapeDataString(cookie)}");
        else throw MessengerFailure.Unauthorized();

        try
        {
            using var response = await client.SendAsync(request, http.RequestAborted);
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
                throw MessengerFailure.Unauthorized();
            if (response.StatusCode != HttpStatusCode.OK) throw MessengerFailure.SsoUnavailable();
            var profile = await response.Content.ReadFromJsonAsync<JsonElement>(http.RequestAborted);
            if (profile.ValueKind != JsonValueKind.Object || !profile.TryGetProperty("id", out var id)
                || id.ValueKind != JsonValueKind.String || !id.TryGetGuid(out var actorId) || actorId == Guid.Empty)
                throw MessengerFailure.SsoUnavailable();
            return actorId;
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or NotSupportedException
            || ex is OperationCanceledException && !http.RequestAborted.IsCancellationRequested)
        {
            throw MessengerFailure.SsoUnavailable();
        }
    }
}
