using System.Net;
using System.Text.Json;
using Scheduling.Application;
using Scheduling.Domain;

namespace Scheduling.Infrastructure;

public sealed class Owners(IHttpClientFactory clients, IHttpContextAccessor accessor) : IOwners
{
    private bool Telegram => accessor.HttpContext!.Request.Path.StartsWithSegments("/internal/v1/telegram");

    public async Task<Actor> IdentifyAsync(CancellationToken ct)
    {
        var row = await GetAsync("sso", Telegram ? "/internal/v1/telegram/profile" : "/api/v1/users/me", ct);
        var role = Text(row, "role")?.ToLowerInvariant();
        if (Telegram && role is ("admin" or "lead")) role = "student";
        if (!Guid.TryParse(Text(row, "id"), out var id) || id == Guid.Empty || role is not ("student" or "teacher" or "admin"))
            throw Fault.Down();
        return new(id, role);
    }

    public async Task<GroupAccess> AccessAsync(string id, CancellationToken ct)
    {
        var prefix = Telegram ? "/internal/v1/telegram" : "/internal/v1";
        var row = await GetAsync("directory", $"{prefix}/groups/{Ids.Check(id)}/access", ct);
        if (!row.TryGetProperty("canRead", out var read) || read.ValueKind is not (JsonValueKind.True or JsonValueKind.False)
            || !row.TryGetProperty("subgroupIds", out var subs) || subs.ValueKind != JsonValueKind.Array)
            throw Fault.Down();
        return new(read.GetBoolean(), row.TryGetProperty("canPublish", out var p) && p.ValueKind == JsonValueKind.True, Strings(subs));
    }

    public async Task CheckGroupAsync(string id, CancellationToken ct)
    {
        await GroupNameAsync(id, ct);
    }

    public async Task<string?> GroupNameAsync(string id, CancellationToken ct)
    {
        var row = await GetAsync("directory", $"/api/v1/groups/{Ids.Check(id)}", ct);
        if (Text(row, "id") != id) throw Fault.Down();
        return Text(row, "name");
    }

    public async Task<RoomCard> RoomAsync(string id, CancellationToken ct)
    {
        var row = await GetAsync("directory", $"/api/v1/directory/rooms/{Ids.Check(id)}", ct);
        if (Text(row, "id") != id || (Text(row, "label") ?? Text(row, "number")) is not { Length: > 0 } label
            || !row.TryGetProperty("capacity", out var cap) || cap.ValueKind != JsonValueKind.Number || !cap.TryGetInt32(out var capacity) || capacity < 0)
            throw Fault.Down();
        if (Text(row, "status") == "archived") throw Fault.Hidden();
        return new(id, label, capacity, row.TryGetProperty("equipment", out var equipment) ? Strings(equipment) : []);
    }

    private static string[] Strings(JsonElement array)
    {
        if (array.ValueKind != JsonValueKind.Array) throw Fault.Down();
        return array.EnumerateArray().Select(x => x.ValueKind == JsonValueKind.String ? x.GetString()! : throw Fault.Down()).ToArray();
    }

    private static string? Text(JsonElement row, string key) =>
        row.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private async Task<JsonElement> GetAsync(string owner, string path, CancellationToken ct)
    {
        var incoming = accessor.HttpContext!.Request;
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        if (incoming.Headers.Authorization.Count > 1) throw Fault.Session();
        if (incoming.Headers.Authorization.Count == 1)
            request.Headers.TryAddWithoutValidation("Authorization", incoming.Headers.Authorization.ToString());
        if (!Telegram && incoming.Cookies.TryGetValue("__Host-sso", out var cookie))
            request.Headers.Add("Cookie", $"__Host-sso={Uri.EscapeDataString(cookie)}");
        if (!request.Headers.Contains("Authorization") && !request.Headers.Contains("Cookie")) throw Fault.Session();
        try
        {
            using var client = clients.CreateClient(owner);
            using var response = await client.SendAsync(request, ct);
            if (response.StatusCode == HttpStatusCode.Unauthorized) throw Fault.Session();
            if (response.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.NotFound) throw Fault.Hidden();
            if (response.StatusCode != HttpStatusCode.OK) throw Fault.Down();
            var value = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
            return value.ValueKind == JsonValueKind.Object ? value : throw Fault.Down();
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException || ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            throw Fault.Down();
        }
    }
}
