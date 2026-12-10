using System.Globalization;
using System.Net;
using System.Runtime.CompilerServices;
using System.Text.Json;
using AiContext.Events;

namespace AiContext.Query;

public sealed class OwnerClient(IHttpClientFactory factory) : IOwners
{
    public async Task<SessionUser> VerifyUserAsync(SessionHeaders session, CancellationToken ct)
    {
        var user = await GetAsync("sso", "/api/v1/users/me", session, ct)
            ?? throw new QueryFailure(503, "identity_unavailable");
        if (!user.GetProperty("id").TryGetGuid(out var id) || id == Guid.Empty ||
            string.IsNullOrWhiteSpace(user.GetProperty("role").GetString())) throw new QueryFailure(503, "identity_unavailable");
        return new(user.GetProperty("role").GetString()!, user.TryGetProperty("leadGroupId", out var lead) ? lead.GetString() : null);
    }

    public async Task<ScheduleGroup> ScheduleGroupAsync(string? requested, SessionUser user, SessionHeaders session, CancellationToken ct)
    {
        var listed = await GetAsync("academic_directory", "/api/v1/groups", session, ct) ?? throw new QueryFailure(503, "owner_unavailable");
        var groups = listed.EnumerateArray().Select(g => new ScheduleGroup(g.GetProperty("id").GetString()!,
            g.GetProperty("name").GetString()!, true)).ToArray();
        if (groups.Any(g => !Streams.Identifier(g.Id) || !ScheduleGroup.ValidName(g.Name))) throw new QueryFailure(503, "owner_unavailable");

        ScheduleGroup? Match(string? value) => groups.FirstOrDefault(g => g.Id == value) ?? groups.FirstOrDefault(g => g.Name == value);
        if (requested != null && Match(requested) is { } explicitGroup) return explicitGroup;

        var preference = await GetAsync("portal", "/api/v1/academic/me/group", session, ct) ?? throw new QueryFailure(503, "owner_unavailable");
        var selected = preference.GetProperty("selectedGroupId").GetString();
        if (selected == null && user.Role is "student" or "lead")
        {
            var profile = await GetAsync("sso", "/api/v1/users/me/student-profile", session, ct) ?? throw new QueryFailure(503, "identity_unavailable");
            var student = profile.GetProperty("studentProfile");
            if (student.ValueKind != JsonValueKind.Null) selected = student.GetProperty("groupId").GetString();
            selected ??= user.LeadGroupId;
        }
        if (selected == null && requested == null)
        {
            var me = await GetAsync("academic_directory", "/api/v1/academic/me", session, ct) ?? throw new QueryFailure(503, "owner_unavailable");
            var members = me.GetProperty("groups").EnumerateArray().ToArray();
            if (members.Length == 1) selected = members[0].GetProperty("id").GetString();
        }
        if (requested != null && selected != requested) throw new QueryFailure(404, "hidden");
        if (selected == null) throw new QueryFailure(409, "group_required");
        if (!ScheduleGroup.ValidName(selected)) throw new QueryFailure(503, "owner_unavailable");
        return Match(selected) ?? new ScheduleGroup(selected, selected, false);
    }

    public async Task<IReadOnlyList<CatalogLesson>?> CatalogLessonsAsync(string group, DateTimeOffset from, DateTimeOffset to, bool firstOnly,
        SessionHeaders session, CancellationToken ct, bool includeOngoing = false)
    {
        var url = $"/api/v1/schedule-catalog/groups/schedule?group={Uri.EscapeDataString(group)}&from={ScheduleInstant(from)}&to={ScheduleInstant(to)}";
        var page = await GetAsync("scheduling", url, session, ct);
        if (page == null) return null;
        var lessons = new List<CatalogLesson>();
        foreach (var item in page.Value.GetProperty("items").EnumerateArray())
        {
            if (!item.GetProperty("startsAt").TryGetDateTimeOffset(out var start)) throw new QueryFailure(503, "incomplete_schedule");
            if (!includeOngoing && start < from || start >= to) continue;
            var id = item.GetProperty("id").GetString();
            var title = item.GetProperty("title").GetString();
            if (!item.GetProperty("endsAt").TryGetDateTimeOffset(out var end)) throw new QueryFailure(503, "incomplete_schedule");
            if (string.IsNullOrWhiteSpace(id) || id.Length > 128 || string.IsNullOrWhiteSpace(title) || end <= start ||
                item.GetProperty("status").GetString() != "scheduled") throw new QueryFailure(503, "incomplete_schedule");
            lessons.Add(new(id, title, start, end, item.GetProperty("room").GetString(), item.GetProperty("teacher").GetString()));
            if (firstOnly) break;
            if (lessons.Count > 100) throw new QueryFailure(503, "too_many_results");
        }
        return lessons;
    }

    public async Task<JsonElement> TimeAdviceAsync(DateTimeOffset from, DateTimeOffset to, IReadOnlyList<CatalogLesson> lessons, SessionHeaders session, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/internal/v1/planner/time-advice")
        {
            Content = JsonContent.Create(new { from, to, busy = lessons.Select(l => new { l.StartsAt, l.EndsAt }) })
        };
        return await SendAsync("planner", request, session, ct) ?? throw new QueryFailure(503, "owner_unavailable");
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
        return await SendAsync(owner, request, session, ct);
    }

    private async Task<JsonElement?> SendAsync(string owner, HttpRequestMessage request, SessionHeaders session, CancellationToken ct)
    {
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
