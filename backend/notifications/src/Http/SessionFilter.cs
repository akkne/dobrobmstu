using System.Net;
using System.Text.Json;

namespace Notifications.Http;

internal sealed class SessionFilter(IHttpClientFactory clients) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        http.Response.Headers.CacheControl = "no-store";
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/users/me");
        if (http.Request.Headers.TryGetValue("Authorization", out var bearer))
            request.Headers.TryAddWithoutValidation("Authorization", bearer.ToString());
        else if (http.Request.Cookies.TryGetValue("__Host-sso", out var cookie))
            request.Headers.TryAddWithoutValidation("Authorization", $"Bearer {cookie}");
        else return Results.Unauthorized();
        try
        {
            using var response = await clients.CreateClient("sso").SendAsync(request, http.RequestAborted);
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
                return Results.StatusCode((int)response.StatusCode);
            if (!response.IsSuccessStatusCode) return Results.StatusCode(503);
            var profile = await response.Content.ReadFromJsonAsync<JsonElement>(http.RequestAborted);
            if (profile.ValueKind != JsonValueKind.Object || !profile.TryGetProperty("id", out var id) ||
                id.ValueKind != JsonValueKind.String || !id.TryGetGuid(out var user)) return Results.StatusCode(503);
            http.Items["user"] = user;
            if (profile.TryGetProperty("role", out var role) && role.ValueKind == JsonValueKind.String)
                http.Items["role"] = role.GetString();
        }
        catch (JsonException) { return Results.StatusCode(503); }
        catch (HttpRequestException) { return Results.StatusCode(503); }
        catch (TaskCanceledException) when (!http.RequestAborted.IsCancellationRequested) { return Results.StatusCode(503); }
        return await next(context);
    }
}
