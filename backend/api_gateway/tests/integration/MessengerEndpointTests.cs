using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using ApiGateway.Messenger;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ApiGateway.Tests.Integration;

public sealed class MessengerEndpointTests
{
    private const string Root = "/api/v1/messenger/conversations";
    private const string Actor = "389bc4b1-acab-44e1-8c22-5a4352e03bf6";
    private const string Peer = "46b1648d-4c49-49b3-acb3-c36fc5c14bf2";

    [Fact]
    public async Task Submit_WhenReplayed_UsesSsoIdentityAndStableCommandIdsAsync()
    {
        using var sso = new TcpListener(IPAddress.Loopback, 0);
        sso.Start();
        var publisher = new RecordingPublisher();
        using var factory = CreateFactory(sso, publisher);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("Cookie", "__Host-sso=test-access");
        client.DefaultRequestHeaders.Add("Idempotency-Key", "meeting-01");
        client.DefaultRequestHeaders.Add("X-User-Id", Peer);
        async Task<Guid> ReadAcceptedAsync(Task<HttpResponseMessage> pending)
        {
            await ReplyToSsoAsync(sso, 200);
            using var response = await pending;
            Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
            Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
            var json = await response.Content.ReadFromJsonAsync<JsonElement>();
            var id = json.GetProperty("commandId").GetGuid();
            Assert.Equal($"/api/v1/messenger/commands/{id}", response.Headers.Location?.OriginalString);
            return id;
        }

        var created = await ReadAcceptedAsync(client.PostAsJsonAsync(Root, new { memberIds = new[] { Peer } }));
        var replay = await ReadAcceptedAsync(client.PostAsJsonAsync(Root, new { memberIds = new[] { Peer, Actor, Peer } }));
        var changed = await ReadAcceptedAsync(client.PostAsJsonAsync(Root, new { memberIds = new[] { Guid.NewGuid().ToString() } }));
        Assert.Equal(created, replay);
        Assert.NotEqual(created, changed);
        var conversation = publisher.Commands[0].ConversationId;
        Assert.All(publisher.Commands, command => Assert.Equal(conversation, command.ConversationId));
        Assert.Equal([Guid.Parse(Actor), Guid.Parse(Peer)], Assert.IsType<Guid[]>(publisher.Commands[0].MemberIds));
        var clientMessage = Guid.NewGuid();
        var path = $"{Root}/{conversation}/messages/{clientMessage}";
        var sent = await ReadAcceptedAsync(client.PutAsJsonAsync(path, new { text = "  Привет!  " }));
        var resent = await ReadAcceptedAsync(client.PutAsJsonAsync(path, new { text = "  Привет!  " }));
        var edited = await ReadAcceptedAsync(client.PutAsJsonAsync(path, new { text = "Привет!" }));
        Assert.Equal(sent, resent);
        Assert.NotEqual(sent, edited);
        Assert.All(publisher.Commands, command => Assert.Equal(Guid.Parse(Actor), command.ActorId));
        Assert.Equal("  Привет!  ", publisher.Commands[3].Text);
        Assert.Equal(clientMessage.ToString(), publisher.Commands[3].IdempotencyKey);
    }

    [Theory]
    [InlineData(true, "ru", "Требуется вход.")]
    [InlineData(false, "en", "Sign in to continue.")]
    public async Task Submit_WhenSessionIsInvalid_ReturnsLocalizedErrorWithoutPublishingAsync(bool sendCookie, string language, string message)
    {
        using var sso = new TcpListener(IPAddress.Loopback, 0);
        sso.Start();
        var publisher = new RecordingPublisher();
        using var factory = CreateFactory(sso, publisher);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.AcceptLanguage.ParseAdd(language);
        if (sendCookie) client.DefaultRequestHeaders.Add("Cookie", "__Host-sso=test-access");
        var request = client.PostAsJsonAsync(Root, new { memberIds = new[] { Peer } });
        if (sendCookie) await ReplyToSsoAsync(sso, 401);
        using var response = await request;
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("unauthorized", json.GetProperty("code").GetString());
        Assert.Equal(message, json.GetProperty("message").GetString());
        Assert.Empty(publisher.Commands);
    }

    [Fact]
    public async Task Submit_WhenBodySuppliesActor_RejectsUnknownPropertyAsync()
    {
        using var sso = new TcpListener(IPAddress.Loopback, 0);
        sso.Start();
        var publisher = new RecordingPublisher();
        using var factory = CreateFactory(sso, publisher);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("Cookie", "__Host-sso=test-access");
        client.DefaultRequestHeaders.Add("Idempotency-Key", "valid-key");
        var pending = client.PostAsJsonAsync(Root, new { memberIds = new[] { Peer }, actorId = Peer });
        await ReplyToSsoAsync(sso, 200);
        using var response = await pending;
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Empty(publisher.Commands);
    }

    [Fact]
    public async Task Publish_WhenBrokerDoesNotAcknowledge_ReturnsUnavailableAsync()
    {
        using var sso = new TcpListener(IPAddress.Loopback, 0);
        sso.Start();
        using var offline = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
        offline.Bind(new IPEndPoint(IPAddress.Loopback, 0));
        using var factory = CreateFactory(sso, bootstrapServers: offline.LocalEndPoint!.ToString()!);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("Cookie", "__Host-sso=test-access");
        client.DefaultRequestHeaders.Add("Idempotency-Key", "valid-key");
        var pending = client.PostAsJsonAsync(Root, new { memberIds = new[] { Peer } });
        await ReplyToSsoAsync(sso, 200);
        using var response = await pending;
        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("broker_unavailable", json.GetProperty("code").GetString());
    }

    private static WebApplicationFactory<Program> CreateFactory(TcpListener sso,
        RecordingPublisher? publisher = null, string bootstrapServers = "unused:9092") =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Messenger:Enabled", "true");
            builder.UseSetting("Messenger:BootstrapServers", bootstrapServers);
            builder.UseSetting("ReverseProxy:Clusters:sso:Destinations:sso:Address", $"http://{sso.LocalEndpoint}");
            if (publisher is not null)
                builder.ConfigureServices(services => services.AddSingleton<ICommandPublisher>(publisher));
        });

    private static async Task ReplyToSsoAsync(TcpListener sso, int status)
    {
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        using var socket = await sso.AcceptTcpClientAsync(deadline.Token);
        using var stream = socket.GetStream();
        using var reader = new StreamReader(stream);
        Assert.Equal("GET /api/v1/users/me HTTP/1.1", await reader.ReadLineAsync(deadline.Token));
        var lines = new List<string>();
        while (await reader.ReadLineAsync(deadline.Token) is { Length: > 0 } line) lines.Add(line);
        Assert.Contains("Cookie: __Host-sso=test-access", lines);
        Assert.DoesNotContain(lines, header => header.StartsWith("X-User-Id:", StringComparison.OrdinalIgnoreCase));
        var body = status == 200 ? JsonSerializer.Serialize(new { id = Actor }) : "{}";
        var reply = $"HTTP/1.1 {status} Status\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: {Encoding.UTF8.GetByteCount(body)}\r\n\r\n{body}";
        await stream.WriteAsync(Encoding.UTF8.GetBytes(reply), deadline.Token);
    }
}
