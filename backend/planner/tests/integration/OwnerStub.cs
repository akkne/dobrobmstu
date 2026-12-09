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
    public bool Revoked { get; set; }
    public bool SchedulingDown { get; set; }
    public bool DirectoryDown { get; set; }
    public bool RepeatScheduleCursor { get; set; }
    public JsonObject[] Lessons { get; set; } = [];
    public List<string> Cookies { get; } = [];

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var cookie = request.Headers.TryGetValues("Cookie", out var headers) ? string.Join(";", headers) : "";
        lock (Cookies) Cookies.Add(cookie);
        var token = request.Headers.Authorization?.Parameter ?? cookie.Replace("__Host-sso=", "");
        var path = request.RequestUri!.AbsolutePath;
        if (!Guid.TryParse(token, out var id)) return Result(HttpStatusCode.Unauthorized);
        if (path == "/api/v1/users/me") return Result(HttpStatusCode.OK, new { id, role = "student" });
        if (DirectoryDown && !path.EndsWith("/schedule")) return Result(HttpStatusCode.ServiceUnavailable);
        var member = id == Publisher || (id == Student && !Revoked);
        if (path == "/api/v1/groups") return Result(HttpStatusCode.OK, new { items = member ? new[] { new { id = Group } } : [] });
        if (path == $"/internal/v1/groups/{Group}/access")
            return Result(HttpStatusCode.OK, new { canRead = member, canPublish = id == Publisher, subgroupIds = member ? new[] { "second" } : [] });
        if (path == $"/api/v1/groups/{Group}/schedule")
        {
            if (SchedulingDown) return Result(HttpStatusCode.ServiceUnavailable);
            var query = Microsoft.AspNetCore.WebUtilities.QueryHelpers.ParseQuery(request.RequestUri.Query);
            if (!query.ContainsKey("from") || !query.ContainsKey("to")) return Result(HttpStatusCode.BadRequest);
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
