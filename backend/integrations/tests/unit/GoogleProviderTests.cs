using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Domain;
using Integrations.Infrastructure.Providers;
using Integrations.Infrastructure.Providers.Google;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace Integrations.Unit.Tests;

public sealed class GoogleProviderTests
{
    private static readonly ExternalCalendar Calendar = new("test@example.invalid", "Test", CalendarAccessRole.Writer);
    private static readonly DecryptedCredentials Credentials = new()
    {
        AccessToken = "synthetic-token",
        Scopes = [GoogleOAuthClient.WriteScope]
    };

    [Fact]
    public void Authorize_WhenImportOnly_UsesReadScopeOfflineAndPkce()
    {
        using var client = new HttpClient(new ProviderFixtureHandler((_, _) => throw new InvalidOperationException()));
        var provider = Provider(client);
        var url = provider.BuildAuthorizationUrl(new(new Uri("https://portal.example.invalid/callback"), "state", "challenge",
            SyncDirection.ImportOnly));
        var query = QueryHelpers.ParseQuery(url.Query);

        Assert.Equal("https://accounts.google.com", url.GetLeftPart(UriPartial.Authority));
        Assert.Equal("offline", query["access_type"].ToString());
        Assert.Equal("S256", query["code_challenge_method"].ToString());
        var scopes = query["scope"].ToString().Split(' ');
        Assert.Contains(GoogleOAuthClient.ReadScope, scopes);
        Assert.DoesNotContain(GoogleOAuthClient.WriteScope, scopes);
    }

    [Fact]
    public async Task Incremental_WhenTokenExpires_ReportsExpiredCursor()
    {
        using var client = new HttpClient(new ProviderFixtureHandler((request, _) =>
        {
            var query = QueryHelpers.ParseQuery(request.RequestUri!.Query);
            Assert.Equal("cursor", query["syncToken"].ToString());
            Assert.Equal("page", query["pageToken"].ToString());
            Assert.Equal("false", query["singleEvents"].ToString());
            return Task.FromResult(Json(HttpStatusCode.Gone, """{"error":{"code":410}}"""));
        }));

        var error = await Assert.ThrowsAsync<IntegrationException>(() => Provider(client).SyncIncrementalAsync(
            Credentials, Calendar, "cursor", "page", CancellationToken.None));
        Assert.Equal(IntegrationErrorCategory.CursorExpired, error.Error.Category);
    }

    [Fact]
    public async Task List_WhenProviderThrottles_UsesRetryAfter()
    {
        using var client = new HttpClient(new ProviderFixtureHandler((_, _) =>
        {
            var reply = Json(HttpStatusCode.Forbidden, """{"error":{"errors":[{"reason":"userRateLimitExceeded"}]}}""");
            reply.Headers.RetryAfter = new RetryConditionHeaderValue(TimeSpan.FromSeconds(45));
            return Task.FromResult(reply);
        }));

        var error = await Assert.ThrowsAsync<IntegrationException>(() => Provider(client).ListEventsAsync(
            Credentials, Calendar, null, CancellationToken.None));
        Assert.Equal(IntegrationErrorCategory.RateLimited, error.Error.Category);
        Assert.Equal(TimeSpan.FromSeconds(45), error.Error.RetryAfter);
    }

    [Fact]
    public async Task Patch_WhenEditingPrivateEvent_SendsEtagAndPreservesForeignProperties()
    {
        using var client = new HttpClient(new ProviderFixtureHandler(async (request, token) =>
        {
            Assert.Equal(HttpMethod.Patch, request.Method);
            Assert.Equal("?sendUpdates=none", request.RequestUri!.Query);
            Assert.Equal("\"v1\"", Assert.Single(request.Headers.IfMatch).ToString());
            Assert.Equal("synthetic-token", request.Headers.Authorization?.Parameter);
            using var json = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(token));
            var body = json.RootElement;
            Assert.Equal("New", body.GetProperty("summary").GetString());
            Assert.False(body.TryGetProperty("attendees", out _));
            Assert.Equal("keep", body.GetProperty("extendedProperties").GetProperty("private").GetProperty("other").GetString());
            return Json(HttpStatusCode.OK, """
                {"id":"event","etag":"\"v2\"","summary":"New","start":{"date":"2026-12-10"},"end":{"date":"2026-12-11"}}
                """);
        }));
        using var raw = JsonDocument.Parse("""
            {"id":"event","etag":"\"v1\"","summary":"Old","start":{"date":"2026-12-10"},"end":{"date":"2026-12-11"},
            "extendedProperties":{"private":{"other":"keep"}}}
            """);
        var previous = GoogleEventMapper.Read(raw.RootElement);
        var value = Assert.IsType<UnifiedCalendarEvent>(previous.Event) with { Title = "New" };
        var updated = await Provider(client).UpdateEventAsync(Credentials, Calendar, previous, value,
            new(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid()), CancellationToken.None);

        Assert.Equal("New", updated.Event?.Title);
        Assert.Equal(new DateOnly(2026, 12, 11), updated.Event?.Time.EndDateExclusive);
    }

    [Fact]
    public void Parse_WhenRecurringInstanceIsCancelled_PreservesOriginalLocalTime()
    {
        using var raw = JsonDocument.Parse("""
            {"id":"override","status":"cancelled","recurringEventId":"series",
            "originalStartTime":{"dateTime":"2026-10-25T02:30:00","timeZone":"Europe/Berlin"}}
            """);
        var item = GoogleEventMapper.Read(raw.RootElement);

        Assert.False(item.IsDeleted);
        Assert.Equal(EventStatus.Cancelled, item.Event?.Status);
        Assert.Equal("series", item.Event?.RecurringMasterExternalId);
        Assert.Equal(TimeSpan.FromHours(2), item.Event?.OriginalOccurrence?.StartDateTime?.Offset);
    }

    private static GoogleCalendarProvider Provider(HttpClient client)
    {
        var time = TimeProvider.System;
        var http = new ProviderHttp(client, time);
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["GOOGLE_OAUTH_CLIENT_ID"] = "synthetic-client",
            ["GOOGLE_OAUTH_CLIENT_SECRET"] = "synthetic-secret"
        }).Build();
        return new GoogleCalendarProvider(http, new GoogleOAuthClient(http, config, time));
    }

    private static HttpResponseMessage Json(HttpStatusCode status, string body) =>
        new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
}
