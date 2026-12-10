using System.Globalization;
using System.Net;
using System.Runtime.CompilerServices;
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
        return new(source, kind, id, version, SafeFacts.Current(source, item.GetProperty("data")));
    }

    public async Task<CurrentFact?> LessonTeacherAsync(string lessonId, long lessonVersion, SessionHeaders session, CancellationToken ct)
    {
        var lesson = await GetAsync("scheduling", $"/internal/v1/context/lesson/{lessonId}", session, ct);
        if (lesson == null || lesson.Value.GetProperty("entityVersion").GetInt64() != lessonVersion)
            throw new QueryFailure(503, "incomplete_schedule");
        if (!lesson.Value.GetProperty("data").TryGetProperty("teacherAccountId", out var teacher) || teacher.ValueKind == JsonValueKind.Null)
            return null;
        if (!teacher.TryGetGuid(out var accountId) || accountId == Guid.Empty) throw new QueryFailure(503, "owner_unavailable");
        var result = await GetAsync("academic_directory", $"/internal/v1/context/lesson-teacher/{accountId:D}", session, ct);
        if (result == null) return null;
        var item = result.Value;
        var id = item.GetProperty("entityId").GetString();
        if (!Streams.Identifier(id) || item.GetProperty("entityType").GetString() != "teacher" ||
            !item.GetProperty("entityVersion").TryGetInt64(out var version) || version < 1)
            throw new QueryFailure(503, "owner_unavailable");
        return new("academic_directory", "teacher", id!, version, SafeFacts.Current("academic_directory", item.GetProperty("data")));
    }

    public async Task VerifyGroupAsync(string group, SessionHeaders session, CancellationToken ct)
    {
        var access = await GetAsync("academic_directory", $"/internal/v1/groups/{group}/access", session, ct);
        if (!access.HasValue || !access.Value.GetProperty("canRead").GetBoolean()) throw new QueryFailure(404, "hidden");
    }

    public async IAsyncEnumerable<ScheduledLesson> ScheduleAsync(string group, DateTimeOffset from, DateTimeOffset to,
        SessionHeaders session, [EnumeratorCancellation] CancellationToken ct)
    {
        var path = $"/api/v1/groups/{group}/schedule?from={ScheduleInstant(from)}&to={ScheduleInstant(to)}&limit=100";
        var cursor = 0;
        while (true)
        {
            var json = await GetAsync("scheduling", $"{path}&cursor={cursor}", session, ct) ?? throw new QueryFailure(404, "hidden");
            foreach (var item in json.GetProperty("items").EnumerateArray())
            {
                var id = item.GetProperty("id").GetString();
                if (!Streams.Identifier(id) || !item.GetProperty("startsAt").TryGetDateTimeOffset(out var start) ||
                    !item.GetProperty("revision").TryGetInt64(out var revision) || revision < 1)
                    throw new QueryFailure(503, "owner_unavailable");
                if (start >= from && start < to) yield return new(id!, start, revision);
            }
            if (!json.TryGetProperty("nextCursor", out var next) || next.ValueKind == JsonValueKind.Null) yield break;
            if (!int.TryParse(next.GetString(), out var nextCursor) || nextCursor <= cursor) throw new QueryFailure(503, "incomplete_schedule");
            cursor = nextCursor;
        }
    }

    private static string ScheduleInstant(DateTimeOffset value) =>
        value.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss.ffffff'Z'", CultureInfo.InvariantCulture);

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
