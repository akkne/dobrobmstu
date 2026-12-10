using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace PersonalPlanner.Tests;

public sealed class OwnerStub : HttpMessageHandler
{
    public Guid Publisher { get; } = Guid.NewGuid();
    public Guid Student { get; } = Guid.NewGuid();
    public Guid Stranger { get; } = Guid.NewGuid();
    public string Group { get; } = Guid.NewGuid().ToString();
    public Guid CourseStudent { get; } = Guid.NewGuid();
    public Guid CourseTeacher { get; } = Guid.NewGuid();
    public Guid OtherTeacher { get; } = Guid.NewGuid();
    public string Offering => Group;
    public bool CourseRevoked { get; set; }
    public bool CoursePublishRevoked { get; set; }
    public bool MalformedCourseAccess { get; set; }
    public bool Revoked { get; set; }
    public bool SchedulingDown { get; set; }
    public bool DirectoryDown { get; set; }
    public bool RepeatScheduleCursor { get; set; }
    public JsonObject[] Lessons { get; set; } = [];
    public JsonObject[] TeachingLessons { get; set; } = [];
    public List<string> Cookies { get; } = [];

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var cookie = request.Headers.TryGetValues("Cookie", out var headers) ? string.Join(";", headers) : "";
        lock (Cookies) Cookies.Add(cookie);
        var token = request.Headers.Authorization?.Parameter ?? cookie.Replace("__Host-sso=", "");
        var path = request.RequestUri!.AbsolutePath;
        if (!Guid.TryParse(token, out var id)) return Result(HttpStatusCode.Unauthorized);
        var teacher = id == CourseTeacher || id == OtherTeacher;
        if (path == "/api/v1/users/me") return Result(HttpStatusCode.OK, new { id, role = teacher ? "teacher" : "student" });
        if (path.EndsWith("/homework-audience", StringComparison.Ordinal))
        {
            var lessonId = path.Split('/')[4];
            var lesson = TeachingLessons.SingleOrDefault(x => (string?)x["id"] == lessonId);
            return id == CourseTeacher && lesson is not null
                ? Result(HttpStatusCode.OK, new { id = lessonId, title = "Discrete mathematics", offeringId = Offering, accountIds = new[] { Student, CourseStudent } })
                : Result(HttpStatusCode.NotFound);
        }
        const string teaching = "/internal/v1/teaching/lessons";
        if (path == teaching || path.StartsWith(teaching + "/", StringComparison.Ordinal))
        {
            if (SchedulingDown) return Result(HttpStatusCode.ServiceUnavailable);
            if (!teacher) return Result(HttpStatusCode.Forbidden);
            var lessons = id == CourseTeacher ? TeachingLessons : [];
            if (path == teaching) return Result(HttpStatusCode.OK, new { items = lessons });
            var lesson = lessons.SingleOrDefault(x => (string?)x["id"] == path[(teaching.Length + 1)..]);
            return lesson is null ? Result(HttpStatusCode.NotFound) : Result(HttpStatusCode.OK, lesson);
        }
        if (DirectoryDown && !path.EndsWith("/schedule")) return Result(HttpStatusCode.ServiceUnavailable);
        var member = id == Publisher || (id == Student && !Revoked);
        var courseReader = teacher || (id == CourseStudent && !CourseRevoked);
        if (path == "/api/v1/academic/me/offerings")
        {
            // Discovery may still name an offering after its access has been revoked.
            if (!teacher && id != CourseStudent) return Result(HttpStatusCode.OK, new { items = Array.Empty<object>() });
            var query = Microsoft.AspNetCore.WebUtilities.QueryHelpers.ParseQuery(request.RequestUri.Query);
            return query.TryGetValue("cursor", out var courseCursor) && courseCursor == "courses/2"
                ? Result(HttpStatusCode.OK, new { items = new[] { new { offeringId = Offering, name = "Physics" } }, nextCursor = (string?)null })
                : Result(HttpStatusCode.OK, new { items = new[] { new { offeringId = "other-course" } }, nextCursor = "courses/2" });
        }
        if (path == $"/internal/v1/offerings/{Offering}/access")
        {
            if (MalformedCourseAccess) return Result(HttpStatusCode.OK, new { canRead = true });
            return Result(HttpStatusCode.OK, new { canRead = courseReader, canPublish = teacher && !CoursePublishRevoked });
        }
        if (path == $"/api/v1/offerings/{Offering}" && (courseReader || member)) return Result(HttpStatusCode.OK, new { offeringId = Offering });
        if (path == "/api/v1/groups") return Result(HttpStatusCode.OK, new { items = member || id == CourseTeacher ? new[] { new { id = Group, name = "ИУ7-31Б" } } : [] });
        if (path == $"/internal/v1/groups/{Group}/access")
            return Result(HttpStatusCode.OK, new { canRead = member, canPublish = id == Publisher, subgroupIds = member ? new[] { "second" } : [] });
        if (path == $"/api/v1/groups/{Group}/schedule")
        {
            if (SchedulingDown) return Result(HttpStatusCode.ServiceUnavailable);
            var query = Microsoft.AspNetCore.WebUtilities.QueryHelpers.ParseQuery(request.RequestUri.Query);
            const string scheduleFormat = "yyyy-MM-dd'T'HH:mm:ss.ffffffzzz";
            if (!DateTimeOffset.TryParseExact(query["from"], scheduleFormat, System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.None, out _) ||
                !DateTimeOffset.TryParseExact(query["to"], scheduleFormat, System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.None, out _))
                return Result(HttpStatusCode.BadRequest);
            const string next = "next/page+1";
            if (RepeatScheduleCursor || (Lessons.Length > 0 && !query.ContainsKey("cursor")))
                return Result(HttpStatusCode.OK, new { items = Array.Empty<JsonObject>(), nextCursor = next });
            if (query.TryGetValue("cursor", out var cursor) && cursor != next) return Result(HttpStatusCode.BadRequest);
            return Result(HttpStatusCode.OK, new { items = Lessons, nextCursor = (string?)null });
        }
        return Result(HttpStatusCode.NotFound);
    }

    private static Task<HttpResponseMessage> Result(HttpStatusCode status, object? body = null) =>
        Task.FromResult(new HttpResponseMessage(status) { Content = JsonContent.Create(body ?? new { }) });
}
