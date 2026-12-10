using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace ApiGateway.Tests.Integration;

public sealed class OperationsTests
{
    [Fact]
    public async Task Operations_WhenAdminReads_CountsLoginAndDistinctActivityAndEnforcesRole()
    {
        using var sso = new TcpListener(IPAddress.Loopback, 0);
        sso.Start();
        using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            builder.UseSetting("ReverseProxy:Clusters:sso:Destinations:sso:Address", $"http://{sso.LocalEndpoint}"));
        using var client = factory.CreateClient();
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        const string operations = "/api/v1/admin/operations";
        using var anonymous = await client.GetAsync(operations + "/traffic", deadline.Token);
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);

        using var login = await CallAsync(HttpMethod.Post, "/api/v1/session", null, "/api/v1/session", "{}");
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        const string student = """{"id":"a91345eb-6794-402e-a213-82ce6474e2eb","role":"student"}""";
        const string admin = """{"id":"e28284f7-36f0-477e-be8a-aac41ffca50f","role":"admin"}""";
        using var forbidden = await CallAsync(HttpMethod.Get, operations + "/traffic", "student", "/api/v1/users/me", student);
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
        using var traffic = await CallAsync(HttpMethod.Get, operations + "/traffic", "admin", "/api/v1/users/me", admin);
        var report = await traffic.Content.ReadFromJsonAsync<JsonElement>(deadline.Token);
        Assert.Equal("no-store", traffic.Headers.CacheControl?.ToString());
        var counts = report.GetProperty("current").EnumerateArray().ToArray();
        Assert.Equal(1, Assert.Single(counts, row => row.GetProperty("operation").GetString() == "login").GetProperty("count").GetInt64());
        Assert.Equal(1, Assert.Single(counts, row => row.GetProperty("operation").GetString() == "gateway").GetProperty("count").GetInt64());

        for (var index = 0; index < 2; index++)
        {
            using var recorded = await CallAsync(HttpMethod.Post, "/api/v1/portal-activity", "student", "/api/v1/users/me",
                student, new { section = "schedule" });
            Assert.Equal(HttpStatusCode.NoContent, recorded.StatusCode);
        }

        using var activity = await CallAsync(HttpMethod.Get, operations + "/activity", "admin", "/api/v1/users/me", admin);
        var usage = await activity.Content.ReadFromJsonAsync<JsonElement>(deadline.Token);
        var rows = usage.GetProperty("week").EnumerateArray().ToArray();
        Assert.Equal(2, rows.Length);
        Assert.All(rows, row =>
        {
            Assert.Equal("student", row.GetProperty("role").GetString());
            Assert.Equal(1, row.GetProperty("current").GetInt32());
            Assert.Equal(0, row.GetProperty("previous").GetInt32());
        });

        async Task<HttpResponseMessage> CallAsync(HttpMethod method, string path, string? bearer,
            string expectedUpstream, string response, object? body = null)
        {
            using var request = new HttpRequestMessage(method, path);
            if (bearer is not null) request.Headers.Add("Authorization", "Bearer " + bearer);
            if (body is not null) request.Content = JsonContent.Create(body);
            var pending = client.SendAsync(request, deadline.Token);
            using var socket = await sso.AcceptTcpClientAsync(deadline.Token);
            await using var stream = socket.GetStream();
            using var reader = new StreamReader(stream);
            var upstreamMethod = expectedUpstream == "/api/v1/session" ? "POST" : "GET";
            Assert.Equal($"{upstreamMethod} {expectedUpstream} HTTP/1.1", await reader.ReadLineAsync(deadline.Token));
            while (await reader.ReadLineAsync(deadline.Token) is { Length: > 0 }) { }
            var content = Encoding.UTF8.GetBytes(response);
            var headers = Encoding.ASCII.GetBytes($"HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: {content.Length}\r\n\r\n");
            await stream.WriteAsync(headers, deadline.Token);
            await stream.WriteAsync(content, deadline.Token);
            return await pending;
        }
    }
}
