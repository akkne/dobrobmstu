using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using SupportService.Application;

namespace SupportService.Http;

internal sealed class SsoSession(HttpClient client)
{
    internal async Task<Caller> IdentifyAsync(HttpContext context)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/users/me");
        var auth = context.Request.Headers.Authorization;
        if (auth.Count > 0)
        {
            if (auth.Count != 1 || !AuthenticationHeaderValue.TryParse(auth[0], out var header) ||
                !header.Scheme.Equals("Bearer", StringComparison.OrdinalIgnoreCase) || string.IsNullOrEmpty(header.Parameter))
                throw new SupportFailure(401, "unauthorized");
            request.Headers.Authorization = header;
        }
        else if (context.Request.Cookies.TryGetValue("__Host-sso", out var cookie) && cookie.Length is > 0 and <= 8192)
        {
            request.Headers.Add("Cookie", $"__Host-sso={Uri.EscapeDataString(cookie)}");
        }
        else
        {
            throw new SupportFailure(401, "unauthorized");
        }

        try
        {
            using var response = await client.SendAsync(request, context.RequestAborted);
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
                throw new SupportFailure(401, "unauthorized");
            response.EnsureSuccessStatusCode();
            var actor = await response.Content.ReadFromJsonAsync<Caller>(context.RequestAborted);
            if (actor is null || actor.Id == Guid.Empty || string.IsNullOrWhiteSpace(actor.Role))
                throw new SupportFailure(503, "support_unavailable");
            return actor;
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or NotSupportedException ||
            ex is OperationCanceledException && !context.RequestAborted.IsCancellationRequested)
        {
            throw new SupportFailure(503, "support_unavailable");
        }
    }
}
