using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace PersonalPlanner;

public sealed class Owners(IHttpClientFactory clients, IHttpContextAccessor accessor) : IOwners
{
    private bool Telegram => accessor.HttpContext!.Request.Path.StartsWithSegments("/internal/v1/telegram");

    public string? Role { get; private set; }
    private async Task<JsonNode> ReadAsync(string clientName, string path, CancellationToken ct)
    {
        var incoming = accessor.HttpContext!.Request;
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        if (incoming.Headers.Authorization.Count == 1)
            request.Headers.TryAddWithoutValidation("Authorization", (string?)incoming.Headers.Authorization);
        if (!Telegram && incoming.Cookies.TryGetValue("__Host-sso", out var cookie) && cookie.Length <= 8192 &&
            cookie.All(ch => ch > 32 && ch < 127 && ch is not (';' or ',' or '"' or '\\')))
            request.Headers.TryAddWithoutValidation("Cookie", $"__Host-sso={cookie}");
        if (!request.Headers.Contains("Authorization") && !request.Headers.Contains("Cookie")) throw PlannerError.Session();
        try
        {
            using var response = await clients.CreateClient(clientName).SendAsync(request, ct);
            if (response.StatusCode == HttpStatusCode.Unauthorized) throw PlannerError.Session();
            if (clientName == "Sso" && response.StatusCode == HttpStatusCode.Forbidden) throw PlannerError.Session();
            if (clientName == "Sso" && !response.IsSuccessStatusCode) throw PlannerError.Unavailable();
            if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Forbidden) throw PlannerError.Hidden();
            if (!response.IsSuccessStatusCode) throw PlannerError.Unavailable();
            return await response.Content.ReadFromJsonAsync<JsonNode>(ct) ?? throw PlannerError.Unavailable();
        }
        catch (HttpRequestException) { throw PlannerError.Unavailable(); }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { throw PlannerError.Unavailable(); }
        catch (JsonException) { throw PlannerError.Unavailable(); }
    }

    public async Task<Guid> UserAsync(CancellationToken ct)
    {
        var data = await ReadAsync("Sso", Telegram ? "/internal/v1/telegram/profile" : "/api/v1/users/me", ct);
        if (data is not JsonObject profile || profile["id"] is not JsonValue idNode || !idNode.TryGetValue<string>(out var rawId) ||
            !Guid.TryParse(rawId, out var id) || id == Guid.Empty || profile["role"] is not JsonValue roleNode ||
            !roleNode.TryGetValue<string>(out var role) || string.IsNullOrEmpty(role)) throw PlannerError.Unavailable();
        Role = role;
        return id;
    }

    public async Task<GroupAccess> AccessAsync(string group, CancellationToken ct)
    {
        try
        {
            var json = await ReadAsync("Directory", $"/internal/v1/groups/{Uri.EscapeDataString(group)}/access", ct);
            if (json is not JsonObject body) throw PlannerError.Unavailable();
            return new(body.Flag("canRead"), body.Flag("canPublish"), body.Array("subgroupIds", 1000)
                .Select(s => s is JsonValue v && v.TryGetValue<string>(out var id) ? id : throw PlannerError.Unavailable()).ToArray());
        }
        catch (PlannerError error) when (error.Status == 404) { return new(false, false, []); }
        catch (PlannerError error) when (error.Status == 400) { throw PlannerError.Unavailable(); }
    }

    public async Task<OfferingAccess> OfferingAccessAsync(string offeringId, CancellationToken ct)
    {
        try
        {
            var json = await ReadAsync("Directory", $"/internal/v1/offerings/{Uri.EscapeDataString(offeringId)}/access", ct);
            if (json is not JsonObject body) throw PlannerError.Unavailable();
            return new(body.Flag("canRead"), body.Flag("canPublish"));
        }
        catch (PlannerError error) when (error.Status == 404) { return new(false, false); }
        catch (PlannerError error) when (error.Status == 400) { throw PlannerError.Unavailable(); }
    }

    public Task<string[]> GroupsAsync(CancellationToken ct) => DirectoryIdsAsync(Telegram ? "/internal/v1/telegram/groups" : "/api/v1/groups", "id", ct);
    private Task<List<JsonObject>>? _offerings;

    public async Task<string[]> OfferingsAsync(CancellationToken ct) =>
        (await OfferingsCoreAsync(ct)).Select(item => item.Identifier("offeringId")).Distinct().ToArray();

    public async Task<IReadOnlyDictionary<string, string>> OfferingNamesAsync(CancellationToken ct)
    {
        var names = new Dictionary<string, string>();
        foreach (var item in await OfferingsCoreAsync(ct))
            if (item["name"] is not null) names[item.Identifier("offeringId")] = item.Text("name", 500);
        return names;
    }

    private async Task<List<JsonObject>> OfferingsCoreAsync(CancellationToken ct)
    {
        try
        {
            var items = await (_offerings ??= ReadPagesAsync("Directory", "/api/v1/academic/me/offerings", ct));
            foreach (var item in items) item.Identifier("offeringId");
            return items;
        }
        catch (PlannerError e) when (e.Status is 400 or 404) { throw PlannerError.Unavailable(); }
    }

    private async Task<string[]> DirectoryIdsAsync(string path, string field, CancellationToken ct)
    {
        try
        {
            var items = await ReadPagesAsync("Directory", path, ct);
            return items.Select(item => item.Identifier(field)).Distinct().ToArray();
        }
        catch (PlannerError e) when (e.Status is 400 or 404) { throw PlannerError.Unavailable(); }
    }

    private async Task<List<JsonObject>> ReadPagesAsync(string owner, string path, CancellationToken ct)
    {
        const int maxItems = 2000;
        const int maxPages = 64;
        var items = new List<JsonObject>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var pagePath = path;
        for (var pageNumber = 0; pageNumber < maxPages; pageNumber++)
        {
            var data = await ReadAsync(owner, pagePath, ct);
            var page = data as JsonObject;
            var rows = data as JsonArray ?? page?["items"] as JsonArray;
            if (rows is null || rows.Count > maxItems - items.Count) throw PlannerError.Unavailable();
            items.AddRange(rows.Select(row => row as JsonObject ?? throw PlannerError.Unavailable()));
            if (page?["nextCursor"] is null) return items;
            if (page["nextCursor"] is not JsonValue value || !value.TryGetValue<string>(out var cursor) ||
                string.IsNullOrWhiteSpace(cursor) || cursor.Length > 2048 || !seen.Add(cursor)) throw PlannerError.Unavailable();
            pagePath = Microsoft.AspNetCore.WebUtilities.QueryHelpers.AddQueryString(path, "cursor", cursor);
        }
        throw PlannerError.Unavailable();
    }

    public async Task<JsonObject[]> LessonsAsync(string group, Period period, CancellationToken ct, bool includeCatalog = false)
    {
        var prefix = Telegram ? "/internal/v1/telegram" : "/api/v1";
        var path = SchedulePath($"{prefix}/groups/{Uri.EscapeDataString(group)}/schedule", period);
        if (includeCatalog && !Telegram) path += "&includeCatalog=true";
        var records = await ReadPagesAsync("Scheduling", path, ct);
        try
        {
            return records.Where(item => (string?)item["status"] != "cancelled").Select(item =>
            {
                var slot = Input.Range(item.Instant("startsAt"), item.Instant("endsAt"));
                return Input.Json(new
                {
                    id = item.Identifier("id"),
                    title = item.Text("title", 240),
                    startsAt = slot.Start,
                    endsAt = slot.End,
                    room = item["room"],
                    offeringId = item["offeringId"],
                    lessonKind = item["lessonKind"],
                    deliveryMode = item["deliveryMode"]
                });
            }).ToArray();
        }
        catch (PlannerError e) when (e.Status == 400) { throw PlannerError.Unavailable(); }
    }

    private static string SchedulePath(string path, Period period)
    {
        const string scheduleFormat = "yyyy-MM-dd'T'HH:mm:ss.ffffffzzz";
        var from = period.Start.ToString(scheduleFormat, CultureInfo.InvariantCulture);
        var to = period.End.ToString(scheduleFormat, CultureInfo.InvariantCulture);
        return $"{path}?from={Uri.EscapeDataString(from)}&to={Uri.EscapeDataString(to)}";
    }

    public async Task<TeachingLesson[]> TeachingLessonsAsync(Period period, CancellationToken ct)
    {
        var records = await ReadPagesAsync("Scheduling", SchedulePath("/internal/v1/teaching/lessons", period), ct);
        try
        {
            return records.Select(item =>
            {
                var slot = Input.Range(item.Instant("startsAt"), item.Instant("endsAt"));
                var groups = item.Array("groupIds", 32).Select(value =>
                    value is JsonValue json && json.TryGetValue<string>(out var id)
                        ? Input.Identifier(id, "groupIds") : throw PlannerError.Unavailable()).ToArray();
                return new TeachingLesson(item.Identifier("id"), item.Text("title", 240), slot.Start, slot.End, groups,
                    item["room"] is null ? null : item.Text("room", 500));
            }).ToArray();
        }
        catch (PlannerError e) when (e.Status == 400) { throw PlannerError.Unavailable(); }
    }

    public async Task<HomeworkAudience> HomeworkAudienceAsync(string lessonId, CancellationToken ct)
    {
        var data = await ReadAsync("Directory", $"/internal/v1/lessons/{Uri.EscapeDataString(lessonId)}/homework-audience", ct);
        var audience = data.Deserialize<HomeworkAudience>(JsonSerializerOptions.Web);
        if (audience?.Id != lessonId || string.IsNullOrWhiteSpace(audience.Title) || audience.AccountIds is null ||
            audience.AccountIds.Contains(Guid.Empty)) throw PlannerError.Unavailable();
        return audience;
    }

    public async Task CheckTeachingLessonAsync(string lessonId, CancellationToken ct)
    {
        var data = await ReadAsync("Scheduling", $"/internal/v1/teaching/lessons/{lessonId}", ct);
        if (data is not JsonObject record || record["id"] is not JsonValue id || !id.TryGetValue<string>(out var value) ||
            value != lessonId) throw PlannerError.Unavailable();
    }

    public async Task<Dictionary<string, string>> GroupNamesAsync(CancellationToken ct)
    {
        try
        {
            var groups = await ReadPagesAsync("Directory", "/api/v1/groups", ct);
            var names = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var group in groups) names[group.Identifier("id")] = group.Text("name", 256);
            return names;
        }
        catch (PlannerError e) when (e.Status is 400 or 404 or 503) { return []; }
    }

    public async Task<bool> CanReadLessonChangeAsync(string lesson, long revision, CancellationToken ct)
    {
        var path = $"/internal/v1/telegram/lessons/{Uri.EscapeDataString(lesson)}/changes/{revision}";
        var answer = await ReadAsync("Scheduling", path, ct);
        return answer is JsonValue json && json.TryGetValue<bool>(out var visible) ? visible : throw PlannerError.Unavailable();
    }

    public async Task CheckLinksAsync(JsonObject fields, CancellationToken ct)
    {
        if (fields["offeringId"] is not null)
            await ReadAsync("Directory", $"/api/v1/offerings/{fields.Identifier("offeringId")}", ct);
        if (fields["lessonId"] is not null)
            await ReadAsync("Scheduling", $"/internal/v1/context/lesson/{fields.Identifier("lessonId")}", ct);
    }
}
