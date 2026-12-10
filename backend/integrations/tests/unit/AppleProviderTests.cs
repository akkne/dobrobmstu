using System.Net;
using System.Text;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Infrastructure.Providers;
using Integrations.Infrastructure.Providers.Apple;
using Xunit;

namespace Integrations.Unit.Tests;

public sealed class AppleProviderTests
{
    [Theory]
    [InlineData("127.0.0.1")]
    [InlineData("169.254.169.254")]
    [InlineData("10.0.0.1")]
    [InlineData("100.64.1.1")]
    [InlineData("::1")]
    [InlineData("::ffff:192.168.10.2")]
    [InlineData("fd00::1")]
    public void AppleNetwork_WhenAddressIsPrivate_RejectsAddress(string address) =>
        Assert.False(AppleCalendarNetwork.IsPublicAddress(IPAddress.Parse(address)));

    [Fact]
    public async Task Discovery_WhenServerReturnsForeignRedirect_StopsBeforeSendingCredentials()
    {
        var requests = 0;
        using var client = new HttpClient(new ProviderFixtureHandler((_, _) =>
        {
            requests++;
            var redirect = new HttpResponseMessage(HttpStatusCode.TemporaryRedirect);
            redirect.Headers.Location = new Uri("https://calendar.example.invalid/private/");
            return Task.FromResult(redirect);
        }));

        var error = await Assert.ThrowsAsync<IntegrationException>(() => Provider(client).AuthenticateAndDiscoverAsync(
            new("test@example.invalid", "abcd-efgh-ijkl-mnop"), CancellationToken.None));
        Assert.Equal(IntegrationErrorCategory.InvalidProviderResponse, error.Error.Category);
        Assert.Equal(1, requests);
    }

    [Fact]
    public async Task Discovery_WhenResponseContainsDtd_RejectsResponse()
    {
        using var client = new HttpClient(new ProviderFixtureHandler((_, _) => Task.FromResult(Multi("""
            <!DOCTYPE multistatus [<!ENTITY file SYSTEM "file:///test-provider-fixture">]>
            <d:multistatus xmlns:d="DAV:">&file;</d:multistatus>
            """))));

        var error = await Assert.ThrowsAsync<IntegrationException>(() => Provider(client).AuthenticateAndDiscoverAsync(
            new("test@example.invalid", "abcd-efgh-ijkl-mnop"), CancellationToken.None));
        Assert.Equal(IntegrationErrorCategory.InvalidProviderResponse, error.Error.Category);
    }

    [Fact]
    public async Task Discovery_WhenCalDavReportsSupportedCapabilities_UsesCollectionPermissions()
    {
        using var client = new HttpClient(new ProviderFixtureHandler((request, _) =>
        {
            Assert.Equal("PROPFIND", request.Method.Method);
            Assert.Equal("Basic", request.Headers.Authorization?.Scheme);
            var property = request.RequestUri!.AbsolutePath switch
            {
                "/" => "<d:current-user-principal><d:href>/123/principal/</d:href></d:current-user-principal>",
                "/123/principal/" => "<c:calendar-home-set><d:href>/123/calendars/</d:href></c:calendar-home-set>",
                "/123/calendars/" => """
                    <d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:displayname>My calendar</d:displayname>
                    <d:current-user-privilege-set><d:privilege><d:read/></d:privilege></d:current-user-privilege-set>
                    <d:supported-report-set><d:supported-report><d:report><d:sync-collection/></d:report></d:supported-report></d:supported-report-set>
                    """,
                _ => throw new InvalidOperationException()
            };
            return Task.FromResult(Multi($"""
                <d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
                <d:response><d:href>/123/calendars/example/</d:href><d:propstat>
                <d:prop>{property}</d:prop><d:status>HTTP/1.1 200 OK</d:status>
                </d:propstat></d:response></d:multistatus>
                """));
        }));

        var authorization = await Provider(client).AuthenticateAndDiscoverAsync(
            new("test@example.invalid", "abcd-efgh-ijkl-mnop"), CancellationToken.None);
        var calendar = Assert.Single(authorization.Calendars);
        Assert.Equal("/123/principal/", authorization.ExternalAccountId);
        Assert.Equal(CalendarAccessRole.Reader, calendar.AccessRole);
        Assert.Contains(ProviderCapability.IncrementalSyncToken, calendar.Capabilities!);
        Assert.DoesNotContain(ProviderCapability.CalendarWrite, calendar.Capabilities!);
    }

    [Fact]
    public void CalendarObject_WhenReplacingOverride_PreservesMasterAndUnknownProperties()
    {
        var uri = new Uri("https://p42-caldav.icloud.com/123/calendars/test/event.ics");
        var codec = new IcsEventCodec(TimeProvider.System);
        var source = """
            BEGIN:VCALENDAR
            VERSION:2.0
            BEGIN:VEVENT
            UID:test
            DTSTART;TZID=Europe/Berlin:20260329T023000
            DTEND;TZID=Europe/Berlin:20260329T043000
            RRULE:FREQ=WEEKLY
            SUMMARY:Master
            END:VEVENT
            BEGIN:VEVENT
            UID:test
            RECURRENCE-ID;TZID=Europe/Berlin:20260405T023000
            DTSTART;VALUE=DATE:20260405
            DTEND;VALUE=DATE:20260406
            SUMMARY:Old override
            X-APPLE-STRUCTURED-LOCATION:geo:0,0
            END:VEVENT
            END:VCALENDAR
            """;
        var events = codec.Read(uri, "\"v1\"", source);
        var master = Assert.Single(events, item => item.Id == uri.AbsoluteUri);
        var original = Assert.Single(events, item => item.Id != uri.AbsoluteUri);
        Assert.Equal(TimeSpan.FromHours(1), master.Event?.Time.StartDateTime?.Offset);
        Assert.Equal(TimeSpan.FromHours(2), master.Event?.Time.EndDateTime?.Offset);
        Assert.True(original.Event?.Time.IsAllDay);
        var revised = codec.Replace(original, original.Event! with { Title = "Новое событие, со знаком" },
            new(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid()));

        Assert.Contains("X-APPLE-STRUCTURED-LOCATION:geo:0,0", revised);
        Assert.Contains("SUMMARY:Master", revised);
        Assert.Contains("RRULE:FREQ=WEEKLY", revised);
        var updated = Assert.Single(codec.Read(uri, "\"v2\"", revised), item => item.Id == original.Id);
        Assert.Equal("Новое событие, со знаком", updated.Event?.Title);
        Assert.Equal(new DateOnly(2026, 4, 6), updated.Event?.Time.EndDateExclusive);
    }

    private static AppleCalDavProvider Provider(HttpClient client) =>
        new(new ProviderHttp(client, TimeProvider.System), new IcsEventCodec(TimeProvider.System));

    private static HttpResponseMessage Multi(string xml) =>
        new(HttpStatusCode.MultiStatus) { Content = new StringContent(xml, Encoding.UTF8, "application/xml") };
}
