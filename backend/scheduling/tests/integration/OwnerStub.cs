using System.Net;
using System.Net.Http.Json;
using Xunit;

namespace Scheduling.Integration.Tests;

public sealed class OwnerStub : HttpMessageHandler
{
    internal Guid Teacher { get; } = Guid.NewGuid();
    private readonly Guid _otherTeacher = Guid.NewGuid();
    private readonly Guid _admin = Guid.NewGuid();
    private readonly Guid _student = Guid.NewGuid();
    internal bool Visible { get; set; } = true;
    internal bool DirectoryDown { get; set; }
    internal string[] Subgroups { get; set; } = ["lab"];

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        Assert.False(request.Headers.Contains("X-User-Role"));
        var cookie = request.Headers.TryGetValues("Cookie", out var headers) ? headers.Single() : null;
        if (cookie != null) Assert.Equal("__Host-sso=student", cookie);
        var role = request.Headers.Authorization?.Parameter ?? (cookie == null ? null : "student");
        var path = request.RequestUri!.AbsolutePath;
        if (role is not ("admin" or "teacher" or "other-teacher" or "student")) return Status(HttpStatusCode.Unauthorized);
        if (path == "/api/v1/users/me")
        {
            if (role == "other-teacher") return Json(new { id = _otherTeacher, role = "teacher" });
            return Json(new { id = role == "admin" ? _admin : role == "teacher" ? Teacher : _student, role });
        }
        if (path == "/internal/v1/telegram/profile") return request.Headers.Authorization?.Scheme == "Telegram"
            ? Json(new { id = _student, role = "student" }) : Status(HttpStatusCode.Unauthorized);
        if (DirectoryDown) return Status(HttpStatusCode.ServiceUnavailable);
        var id = path.Split('/').Last();
        if (path.StartsWith("/internal/v1/groups/") && id == "access") return Json(new { canRead = Visible, canPublish = false, subgroupIds = Subgroups });
        if (path.StartsWith("/api/v1/groups/")) return Json(new { id });
        if (path.StartsWith("/api/v1/directory/rooms/")) return Json(new { id, label = "Room " + id, capacity = 40, equipment = new[] { "projector", id } });
        return Status(HttpStatusCode.NotFound);
    }
    private static Task<HttpResponseMessage> Json(object value) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(value) });
    private static Task<HttpResponseMessage> Status(HttpStatusCode status) => Task.FromResult(new HttpResponseMessage(status));
}
