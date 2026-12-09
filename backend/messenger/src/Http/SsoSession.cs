using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;

namespace Messenger.Http;

internal sealed class SsoSession(HttpClient client)
{
    internal async Task<string> AuthenticateAsync(HttpRequest request, CancellationToken cancellationToken)
    {
        var authorization = request.Headers.Authorization;
        var token = authorization.Count == 0 ? request.Cookies["__Host-sso"] :
            authorization.Count == 1 && AuthenticationHeaderValue.TryParse(authorization, out var bearer)
                && bearer.Scheme.Equals("Bearer", StringComparison.OrdinalIgnoreCase) ? bearer.Parameter : null;
        if (string.IsNullOrWhiteSpace(token)) throw new SessionFailure(401);

        using var validation = new HttpRequestMessage(HttpMethod.Get, "/api/v1/users/me");
        validation.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        using var response = await client.SendAsync(validation, cancellationToken);
        if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
            throw new SessionFailure((int)response.StatusCode);
        if (!response.IsSuccessStatusCode) throw new SessionFailure(503);
        var profile = await response.Content.ReadFromJsonAsync<JsonElement>(cancellationToken);
        if (profile.ValueKind != JsonValueKind.Object || !profile.TryGetProperty("id", out var id)
            || id.ValueKind != JsonValueKind.String || !id.TryGetGuid(out var actor) || actor == Guid.Empty)
            throw new SessionFailure(503);
        return actor.ToString("D");
    }
}
