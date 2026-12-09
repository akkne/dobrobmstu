using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace ApiGateway.Tests.Integration;

public sealed class GatewayTests
{
    [Theory]
    [InlineData("/api/v1/session/refresh", "ru", "Сервис недоступен.")]
    [InlineData("/health/ready", "en", "The service is unavailable.")]
    public async Task Forward_WhenSsoIsOffline_ReturnsLocalizedFailureAsync(string path, string language, string message)
    {
        // Reserve an unused destination port without accepting connections.
        using var offline = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
        offline.Bind(new IPEndPoint(IPAddress.Loopback, 0));
        using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            builder.UseSetting("ReverseProxy:Clusters:sso:Destinations:sso:Address", $"http://{offline.LocalEndPoint}"));
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.AcceptLanguage.ParseAdd(language);
        using var response = await client.GetAsync(path);
        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal(language, Assert.Single(response.Content.Headers.ContentLanguage));
        var error = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("upstream_unavailable", error.GetProperty("code").GetString());
        Assert.Equal(message, error.GetProperty("message").GetString());
        Assert.False(string.IsNullOrEmpty(error.GetProperty("requestId").GetString()));
    }

    [Fact]
    public async Task Forward_WhenSsoStopsResponding_ReturnsGatewayTimeoutAsync()
    {
        using var silent = new TcpListener(IPAddress.Loopback, 0);
        silent.Start();
        using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("ReverseProxy:Clusters:sso:Destinations:sso:Address", $"http://{silent.LocalEndpoint}");
            builder.UseSetting("ReverseProxy:Clusters:sso:HttpRequest:ActivityTimeout", "00:00:01");
        });
        using var client = factory.CreateClient();
        using var response = await client.GetAsync("/health/ready");
        Assert.Equal(HttpStatusCode.GatewayTimeout, response.StatusCode);
        var error = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("upstream_timeout", error.GetProperty("code").GetString());
    }

    [Theory]
    [InlineData("/api/v1/assistant/questions", "ru")]
    [InlineData("/health/assistant/ready", "en")]
    public async Task Forward_WhenAssistantIsOffline_UsesAssistantClusterAsync(string path, string language)
    {
        using var offline = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
        offline.Bind(new IPEndPoint(IPAddress.Loopback, 0));
        using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            builder.UseSetting("ReverseProxy:Clusters:assistant:Destinations:assistant:Address", $"http://{offline.LocalEndPoint}"));
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.AcceptLanguage.ParseAdd(language);
        using var response = await client.GetAsync(path);
        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal(language, Assert.Single(response.Content.Headers.ContentLanguage));
        var error = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("upstream_unavailable", error.GetProperty("code").GetString());
    }

    [Theory]
    [InlineData("/api/v1/groups", "portal-groups", "academic-directory")]
    [InlineData("/api/v1/groups/group-a/schedule", "group-schedule", "scheduling")]
    [InlineData("/api/v1/me/calendar", "me-calendar", "planner")]
    public async Task Forward_WithAcademicRoutes_KeepsPathAndSelectsOwnerAsync(string path, string route, string cluster)
    {
        using var upstream = new TcpListener(IPAddress.Loopback, 0);
        upstream.Start();
        using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            builder.UseSetting($"ReverseProxy:Routes:{route}:ClusterId", cluster)
                .UseSetting($"ReverseProxy:Clusters:{cluster}:Destinations:{cluster}:Address", $"http://{upstream.LocalEndpoint}"));
        using var client = factory.CreateClient();
        var request = client.GetAsync(path);
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        using var socket = await upstream.AcceptTcpClientAsync(deadline.Token);
        using var stream = socket.GetStream();
        using var reader = new StreamReader(stream);
        Assert.Equal($"GET {path} HTTP/1.1", await reader.ReadLineAsync(deadline.Token));
        await stream.WriteAsync("HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n"u8.ToArray(), deadline.Token);
        using var response = await request;
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Routing_WhenContextIsInternal_ReturnsNotFoundAsync()
    {
        using var factory = new WebApplicationFactory<Program>();
        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync("/internal/v1/context/query", new { intent = "changes" });
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
}
