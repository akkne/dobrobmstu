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
        SetCredentials(context, request);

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

    internal async Task<bool> IsAdminAsync(HttpContext context, Guid id, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, $"/api/v1/admin/users/{id}");
        SetCredentials(context, request);
        try
        {
            using var response = await client.SendAsync(request, ct);
            if (response.StatusCode == HttpStatusCode.NotFound) return false;
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
                throw new SupportFailure(403, "forbidden");
            response.EnsureSuccessStatusCode();
            var actor = await response.Content.ReadFromJsonAsync<Assignee>(ct);
            return actor is { Role: "admin", Disabled: false } && actor.Id == id;
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or NotSupportedException ||
            ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            throw new SupportFailure(503, "support_unavailable");
        }
    }

    private static void SetCredentials(HttpContext context, HttpRequestMessage request)
    {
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
    }
}
