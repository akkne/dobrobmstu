using System.Net;
using System.Net.Http.Json;
using AcademicDirectory.Application;
using Xunit;

namespace AcademicDirectory.Tests;

internal sealed class FakeGradebookSchedule : HttpMessageHandler
{
    public Dictionary<string, GradebookLesson> Lessons { get; } = new();

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        const string prefix = "/internal/v1/gradebook/lessons/";
        var path = request.RequestUri!.AbsolutePath;
        Assert.StartsWith(prefix, path);
        var id = path[prefix.Length..];
        if (!Lessons.TryGetValue(id, out var lesson) || request.Headers.Authorization?.Parameter == "teacher" && id == "another-teacher")
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.NotFound));
        Assert.Contains(request.Headers.Authorization?.Parameter, new[] { "teacher", "admin" });
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(lesson) });
    }
}
