using System.Net;
using System.Text.Json;
using AiContext.Events;

namespace AiContext.Query;

public sealed class OwnerClient(IHttpClientFactory factory) : IOwners
{
    public async Task VerifyUserAsync(SessionHeaders session, CancellationToken ct)
    {
        var user = await GetAsync("sso", "/api/v1/users/me", session, ct)
            ?? throw new QueryFailure(503, "identity_unavailable");
        if (!user.GetProperty("id").TryGetGuid(out var id) || id == Guid.Empty ||
            string.IsNullOrWhiteSpace(user.GetProperty("role").GetString())) throw new QueryFailure(503, "identity_unavailable");
    }

    public async Task<CurrentFact?> ReadAsync(string source, string kind, string id, SessionHeaders session, CancellationToken ct)
    {
        var json = await GetAsync(source, $"/internal/v1/context/{kind}/{id}", session, ct);
        if (!json.HasValue) return null;
        var item = json.Value;
        if (item.GetProperty("entityType").GetString() != kind || item.GetProperty("entityId").GetString() != id ||
            !item.GetProperty("entityVersion").TryGetInt64(out var version) || version < 1 ||
            item.GetProperty("data").ValueKind != JsonValueKind.Object) throw new QueryFailure(503, "owner_unavailable");
        return new(source, kind, id, version, SafeFacts.Current(item.GetProperty("data")));
    }

    public async Task<IReadOnlyList<string>> ScheduleAsync(string group, DateTimeOffset from, DateTimeOffset to, SessionHeaders session, CancellationToken ct)
    {
        var path = $"/api/v1/groups/{group}/schedule?from={Uri.EscapeDataString(from.ToString("O"))}&to={Uri.EscapeDataString(to.ToString("O"))}";
        var json = await GetAsync("scheduling", path, session, ct) ?? throw new QueryFailure(404, "hidden");
        var items = json.GetProperty("items").EnumerateArray().Select(x =>
        {
            var id = x.GetProperty("id").GetString();
            if (!Streams.Identifier(id) || !x.GetProperty("startsAt").TryGetDateTimeOffset(out var start))
                throw new QueryFailure(503, "owner_unavailable");
            return (Id: id!, Start: start);
        });
        if (json.TryGetProperty("nextCursor", out var cursor) && cursor.ValueKind != JsonValueKind.Null)
            throw new QueryFailure(503, "incomplete_schedule");
        return items.Where(x => x.Start >= from && x.Start < to).OrderBy(x => x.Start).ThenBy(x => x.Id).Select(x => x.Id).ToArray();
    }

    private async Task<JsonElement?> GetAsync(string owner, string path, SessionHeaders session, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        session.Apply(request);
        using var client = factory.CreateClient(owner);
        using var response = await client.SendAsync(request, ct);
        if (response.StatusCode == HttpStatusCode.Unauthorized || owner == "sso" && response.StatusCode == HttpStatusCode.Forbidden)
            throw new QueryFailure(401, "unauthorized");
        if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Forbidden) return null;
        if (response.StatusCode != HttpStatusCode.OK) throw new QueryFailure(503, owner == "sso" ? "identity_unavailable" : "owner_unavailable");
        using var doc = JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(ct));
        return doc.RootElement.Clone();
    }
}
