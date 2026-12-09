using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace Scheduling.Integration.Tests;

public sealed class Api(HttpClient client)
{
    internal async Task<JsonElement> CallAsync(HttpMethod method, string path, string role, int expected, object? body = null, string? key = null, string lang = "en")
    {
        using var request = new HttpRequestMessage(method, path);
        if (body != null) request.Content = JsonContent.Create(body);
        if (role == "cookie") request.Headers.Add("Cookie", "tracking=ignored; __Host-sso=student");
        else if (role != "") request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", role);
        request.Headers.Add("X-User-Role", "ignored");
        request.Headers.Add("Accept-Language", lang);
        if (method != HttpMethod.Get) request.Headers.Add("Idempotency-Key", key ?? Guid.NewGuid().ToString());
        using var response = await client.SendAsync(request);
        var content = await response.Content.ReadAsStringAsync();
        Assert.True(expected == (int)response.StatusCode, $"{method} {path}: expected {expected}, got {(int)response.StatusCode}: {content}");
        using var doc = JsonDocument.Parse(content);
        return doc.RootElement.Clone();
    }
}
