using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;

namespace ApiGateway.Operations;

internal sealed class OperationsIdentity(HttpClient client)
{
    internal async Task<IdentityResult> IdentifyAsync(HttpContext context)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/users/me");
        var auth = context.Request.Headers.Authorization;
        if (auth.Count > 0)
        {
            if (auth.Count != 1 || !AuthenticationHeaderValue.TryParse(auth[0], out var header) ||
                !header.Scheme.Equals("Bearer", StringComparison.OrdinalIgnoreCase) || header.Parameter is not { Length: > 0 and <= 8192 })
                return new(401);
            request.Headers.Authorization = header;
        }
        else if (context.Request.Cookies.TryGetValue("__Host-sso", out var cookie) && cookie.Length is > 0 and <= 8192)
        {
            request.Headers.Add("Cookie", $"__Host-sso={Uri.EscapeDataString(cookie)}");
        }
        else
        {
            return new(401);
        }

        try
        {
            using var response = await client.SendAsync(request, context.RequestAborted);
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden) return new(401);
            if (response.StatusCode != HttpStatusCode.OK) return new(503);
            var actor = await response.Content.ReadFromJsonAsync<PortalActor>(context.RequestAborted);
            return actor is { Role: "student" or "teacher" or "lead" or "admin" } && actor.Id != Guid.Empty
                ? new(200, actor) : new(503);
        }
        catch (Exception error) when (error is HttpRequestException or JsonException or NotSupportedException ||
            error is OperationCanceledException && !context.RequestAborted.IsCancellationRequested)
        {
            return new(503);
        }
    }
}
