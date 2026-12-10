using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Routing.Domain;

namespace Routing.Http;

internal sealed class SsoSession(HttpClient client)
{
    internal async Task CheckAsync(HttpContext context)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/users/me");
        var authorization = context.Request.Headers.Authorization;
        if (authorization.Count != 0)
        {
            if (authorization.Count != 1 || !AuthenticationHeaderValue.TryParse(authorization[0], out var header) ||
                !header.Scheme.Equals("Bearer", StringComparison.OrdinalIgnoreCase) || string.IsNullOrWhiteSpace(header.Parameter))
                throw Unauthorized();
            request.Headers.Authorization = header;
        }
        else if (context.Request.Cookies.TryGetValue("__Host-sso", out var cookie) && cookie.Length is > 0 and <= 8192)
        {
            request.Headers.Add("Cookie", $"__Host-sso={Uri.EscapeDataString(cookie)}");
        }
        else
        {
            throw Unauthorized();
        }

        try
        {
            using var response = await client.SendAsync(request, context.RequestAborted);
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
                throw Unauthorized();
            response.EnsureSuccessStatusCode();
            var actor = await response.Content.ReadFromJsonAsync<SsoIdentity>(context.RequestAborted);
            if (actor is null || actor.Id == Guid.Empty)
                throw Unavailable();
        }
        catch (Exception error) when (error is HttpRequestException or JsonException or NotSupportedException ||
            error is OperationCanceledException && !context.RequestAborted.IsCancellationRequested)
        {
            throw Unavailable();
        }
    }

    private static RoutingFailure Unauthorized() => new(401, "authentication_required", "Sign in to the portal.");
    private static RoutingFailure Unavailable() => new(503, "identity_unavailable", "The identity service is unavailable.");
}
