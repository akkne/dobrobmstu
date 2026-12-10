using System.Net;
using System.Net.Http.Json;
using Xunit;

namespace AcademicDirectory.Tests;

internal sealed class FakeSso : HttpMessageHandler
{
    public Guid Admin { get; } = Guid.NewGuid();
    public Guid Student { get; } = Guid.NewGuid();
    public Guid Teacher { get; } = Guid.NewGuid();
    private readonly Guid _other = Guid.NewGuid();
    public bool Offline { get; set; }
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var path = request.RequestUri!.AbsolutePath;
        Assert.Contains(path, new[] { "/api/v1/users/me", "/internal/v1/telegram/profile" });
        var token = request.Headers.Authorization?.Parameter;
        if ((request.Headers.Authorization?.Scheme == "Telegram") != (path == "/internal/v1/telegram/profile"))
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.Unauthorized));
        if (request.Headers.TryGetValues("Cookie", out var cookies))
        {
            Assert.Equal("__Host-sso=student", Assert.Single(cookies));
            token ??= "student";
        }
        if (Offline) return Task.FromResult(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));
        var identity = token switch
        {
            "admin" => new { id = Admin, role = "admin" },
            "student" => new { id = Student, role = "student" },
            "teacher" => new { id = Teacher, role = "teacher" },
            "other" => new { id = _other, role = "student" },
            _ => null
        };
        return Task.FromResult(identity == null ? new HttpResponseMessage(HttpStatusCode.Unauthorized) :
            new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(identity) });
    }
}
