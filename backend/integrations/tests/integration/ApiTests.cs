using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using Integrations.Application.Abstractions;
using Integrations.Domain;
using Integrations.Http;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace Integrations.Integration.Tests;

public sealed class ApiTests
{
    [Fact]
    public async Task Connections_WhenUsingAnotherOwnersId_ReturnsNotFound()
    {
        await using var test = new TestDatabase();
        await using var db = test.Open();
        await db.Database.MigrateAsync();
        var owner = Guid.NewGuid();
        var other = Guid.NewGuid();
        var connection = new IntegrationConnection
        {
            Id = Guid.NewGuid(),
            OwnerAccountId = owner,
            ProviderKey = "test_calendar",
            ExternalAccountId = "test",
            ExternalAccountLabel = "Test",
            CreatedAt = TimeProvider.System.GetUtcNow()
        };
        connection.TryTransition(ConnectionStatus.Connected, TimeProvider.System.GetUtcNow());
        db.IntegrationConnections.Add(connection);
        await db.SaveChangesAsync();

        await using var app = Application(test);
        using var client = app.CreateClient();
        var response = await client.GetAsync($"/api/v1/integrations/connections/{connection.Id}");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", other.ToString());
        response = await client.GetAsync($"/api/v1/integrations/connections/{connection.Id}");
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", owner.ToString());
        response = await client.GetAsync($"/api/v1/integrations/connections/{connection.Id}");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(connection.Id, body.GetProperty("id").GetGuid());
        Assert.False(body.TryGetProperty("credentials", out _));
    }

    [Fact]
    public async Task AppleFlow_WhenCalDavCredentialsAreValidated_ReturnsRealConnectionAndSelectableCalendar()
    {
        await using var test = new TestDatabase();
        await using var db = test.Open();
        await db.Database.MigrateAsync();
        await using var app = Application(test);
        using var client = app.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", Guid.NewGuid().ToString());
        client.DefaultRequestHeaders.Add("Idempotency-Key", Guid.NewGuid().ToString("N"));

        var created = await client.PostAsJsonAsync("/api/v1/integrations/connections/test_calendar/init", new
        {
            email = "test@example.invalid",
            appSpecificPassword = "abcd-efgh-ijkl-mnop"
        });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var result = await created.Content.ReadFromJsonAsync<JsonElement>();
        var id = result.GetProperty("connection").GetProperty("id").GetGuid();
        var label = await client.GetFromJsonAsync<JsonElement>($"/api/v1/integrations/connections/{id}/calendars");
        var resource = Assert.Single(label.GetProperty("items").EnumerateArray()).GetProperty("id").GetGuid();
        var configuration = await client.PutAsJsonAsync($"/api/v1/integrations/connections/{id}/calendars/{resource}/sync-config",
            new { isEnabled = true, direction = "import_only" });
        Assert.Equal(HttpStatusCode.OK, configuration.StatusCode);
        var body = await configuration.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("import_only", body.GetProperty("direction").GetString());
        Assert.Equal(1, body.GetProperty("revision").GetInt32());
        Assert.NotEqual(Guid.Empty, body.GetProperty("initialSyncJobId").GetGuid());
        Assert.Single(await db.IntegrationCredentials.ToListAsync());

        var repeat = await client.PostAsJsonAsync("/api/v1/integrations/connections/test_calendar/init", new
        {
            email = "test@example.invalid",
            appSpecificPassword = "abcd-efgh-ijkl-mnop"
        });
        Assert.Equal(HttpStatusCode.Created, repeat.StatusCode);
        var repeated = await repeat.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(id, repeated.GetProperty("connection").GetProperty("id").GetGuid());

        var changed = await client.PostAsJsonAsync("/api/v1/integrations/connections/test_calendar/init", new
        {
            email = "other@example.invalid",
            appSpecificPassword = "abcd-efgh-ijkl-mnop"
        });
        Assert.Equal(HttpStatusCode.Conflict, changed.StatusCode);
        Assert.Equal("idempotency_conflict", (await changed.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());

        client.DefaultRequestHeaders.Remove("Idempotency-Key");
        client.DefaultRequestHeaders.Add("Idempotency-Key", Guid.NewGuid().ToString("N"));
        var syncPath = $"/api/v1/integrations/sync-configs/{body.GetProperty("id").GetGuid():D}/sync";
        var firstSync = await client.PostAsJsonAsync(syncPath, new { mode = "incremental" });
        var secondSync = await client.PostAsJsonAsync(syncPath, new { mode = "incremental" });
        Assert.Equal(HttpStatusCode.Accepted, firstSync.StatusCode);
        Assert.Equal(HttpStatusCode.Accepted, secondSync.StatusCode);
        Assert.Equal(await firstSync.Content.ReadAsStringAsync(), await secondSync.Content.ReadAsStringAsync());
    }

    private static WebApplicationFactory<Program> Application(TestDatabase test) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder.ConfigureAppConfiguration((_, configuration) => configuration.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:Integrations"] = test.ConnectionString,
                ["INTEGRATIONS_RUN_MODE"] = "api",
                ["Integrations:Providers:test_calendar:Enabled"] = "true",
                ["INTEGRATIONS_MASTER_KEYS"] = JsonSerializer.Serialize(new Dictionary<string, string>
                {
                    ["test"] = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
                }),
                ["INTEGRATIONS_ACTIVE_MASTER_KEY_ID"] = "test",
            }));
            builder.ConfigureServices(services =>
            {
                services.AddHttpClient(SsoIdentityClient.ClientName).ConfigurePrimaryHttpMessageHandler(() => new FixtureSso());
                services.AddSingleton<IIntegrationProvider, FixtureCalendar>();
            });
        });

    private sealed class FixtureSso : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(Guid.TryParse(request.Headers.Authorization?.Parameter, out var owner)
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(new { id = owner, role = "student" }) }
                : new HttpResponseMessage(HttpStatusCode.Unauthorized));
    }

    private sealed class FixtureCalendar : ICredentialInteractiveProvider, ICalendarListProvider
    {
        public ProviderDescriptor Descriptor { get; } =
            new("test_calendar", ProviderCategory.Calendar, AuthKind.AppSpecificPassword, "Календарь", "Calendar");
        public ProviderCapabilities Capabilities { get; } = new([ProviderCapability.CalendarList], 1);

        public Task<ProviderAuthorization> AuthenticateAndDiscoverAsync(InteractiveCredentialInput input, CancellationToken cancellationToken) =>
            Task.FromResult(new ProviderAuthorization("external@email.test", "Test",
                new DecryptedCredentials { AppSpecificPassword = input.AppSpecificPassword },
                [new ExternalCalendar("personal", "Personal", CalendarAccessRole.Reader)]));

        public Task<CalendarListPage> ListCalendarsAsync(DecryptedCredentials credentials, string? pageToken, CancellationToken cancellationToken) =>
            Task.FromResult(new CalendarListPage([new ExternalCalendar("personal", "Personal", CalendarAccessRole.Reader)]));
        public Task<ProviderHealthResult> CheckHealthAsync(DecryptedCredentials credentials, CancellationToken cancellationToken) =>
            Task.FromResult(new ProviderHealthResult());
    }
}
