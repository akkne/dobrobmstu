using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Domain;
using Microsoft.AspNetCore.WebUtilities;

namespace Integrations.Infrastructure.Providers.Google;

internal sealed class GoogleCalendarProvider(ProviderHttp http, GoogleOAuthClient oauth) :
    IOAuth2InteractiveProvider, IRefreshableCredentialProvider, IRevocableCredentialProvider, ICalendarListProvider,
    ICalendarReadProvider, ICalendarIncrementalSyncProvider, ICalendarWriteProvider, IWebhookCapableProvider
{
    internal const string Key = "google_calendar";
    private const string Api = "https://www.googleapis.com/calendar/v3";
    private const int PageSize = 250;

    public ProviderDescriptor Descriptor { get; } = new(Key, ProviderCategory.Calendar, AuthKind.OAuth2Pkce,
        "Календарь Google", "Google Calendar", RequiresPublicWebhookIngress: true);

    public ProviderCapabilities Capabilities { get; } = new(
        [ProviderCapability.CalendarList, ProviderCapability.CalendarRead, ProviderCapability.CalendarWrite,
            ProviderCapability.IncrementalSyncToken, ProviderCapability.WebhookPush, ProviderCapability.AttendeeSilentUpdate],
        PageSize, TimeSpan.FromHours(6), TimeSpan.FromDays(7));

    public Uri BuildAuthorizationUrl(OAuthAuthorizationRequest request) => oauth.BuildAuthorizationUrl(request);

    public async Task<ProviderAuthorization> ExchangeCodeAsync(OAuthCodeExchangeRequest request, CancellationToken cancellationToken)
    {
        var authorized = await oauth.ExchangeAsync(request, cancellationToken);
        var calendars = new List<ExternalCalendar>();
        string? pageToken = null;
        do
        {
            var page = await ListCalendarsAsync(authorized.Credentials, pageToken, cancellationToken);
            calendars.AddRange(page.Items);
            if (page.NextPageToken is not null && (page.NextPageToken == pageToken || calendars.Count > 10_000))
            {
                throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
            }

            pageToken = page.NextPageToken;
        }
        while (pageToken is not null);

        return new ProviderAuthorization(authorized.Id, authorized.Label, authorized.Credentials, calendars);
    }

    public Task<DecryptedCredentials> RefreshAsync(DecryptedCredentials credentials, CancellationToken cancellationToken) =>
        oauth.RefreshAsync(credentials, cancellationToken);

    public Task RevokeAsync(DecryptedCredentials credentials, CancellationToken cancellationToken) =>
        oauth.RevokeAsync(credentials, cancellationToken);

    public async Task<ProviderHealthResult> CheckHealthAsync(DecryptedCredentials credentials, CancellationToken cancellationToken)
    {
        try
        {
            await ListCalendarsAsync(credentials, null, cancellationToken);
            return new ProviderHealthResult();
        }
        catch (IntegrationException exception)
        {
            return new ProviderHealthResult(exception.Error);
        }
    }

    public async Task<CalendarListPage> ListCalendarsAsync(DecryptedCredentials credentials, string? pageToken,
        CancellationToken cancellationToken)
    {
        var url = QueryHelpers.AddQueryString(Api + "/users/me/calendarList", new Dictionary<string, string?>
        {
            ["maxResults"] = PageSize.ToString(CultureInfo.InvariantCulture),
            ["pageToken"] = pageToken,
            ["showHidden"] = "true"
        });
        using var request = Request(HttpMethod.Get, url, credentials);
        using var response = await http.SendAsync(request, cancellationToken);
        await EnsureAsync(response, cancellationToken);
        using var result = await http.ReadJsonAsync(response, cancellationToken);
        var body = result.RootElement;
        return new CalendarListPage(body.Items("items").Select(row => ReadCalendar(row, credentials)).ToArray(), body.Text("nextPageToken"));
    }

    public Task<CalendarDeltaPage> ListEventsAsync(DecryptedCredentials credentials, ExternalCalendar calendar, string? pageToken,
        CancellationToken cancellationToken) => ReadEventsAsync(credentials, calendar, null, pageToken, cancellationToken);

    public Task<CalendarDeltaPage> SyncIncrementalAsync(DecryptedCredentials credentials, ExternalCalendar calendar, string cursor,
        string? pageToken, CancellationToken cancellationToken) => ReadEventsAsync(credentials, calendar, cursor, pageToken, cancellationToken);

    public async Task<ExternalCalendarEvent?> GetEventAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
        string externalEventId, CancellationToken cancellationToken)
    {
        using var request = Request(HttpMethod.Get, EventUrl(calendar, externalEventId), credentials);
        using var response = await http.SendAsync(request, cancellationToken);
        if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone)
        {
            return null;
        }

        await EnsureAsync(response, cancellationToken);
        using var result = await http.ReadJsonAsync(response, cancellationToken);
        return GoogleEventMapper.Read(result.RootElement);
    }

    public string CreateExternalId(ExternalCalendar calendar, EventWriteOptions options)
    {
        var key = Encoding.ASCII.GetBytes($"{options.TargetId:N}:{options.IntegrationEntityId:N}");
        // Hex is a subset of the base32hex alphabet required by Google Calendar.
        return Convert.ToHexStringLower(SHA256.HashData(key));
    }

    public async Task<ExternalCalendarEvent> CreateEventAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
        UnifiedCalendarEvent calendarEvent, EventWriteOptions options, CancellationToken cancellationToken)
    {
        EnsureWritable(credentials, calendar);
        if (calendarEvent.RecurringMasterExternalId is not null)
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.Unsupported);
        }

        var payload = GoogleEventMapper.Write(calendarEvent, calendar, options);
        var id = CreateExternalId(calendar, options);
        payload["id"] = id;
        using var request = Request(HttpMethod.Post, EventUrl(calendar) + "?sendUpdates=none", credentials, payload);
        using var response = await http.SendAsync(request, cancellationToken);
        if (response.StatusCode == HttpStatusCode.Conflict)
        {
            var existing = await GetEventAsync(credentials, calendar, id, cancellationToken);
            if (existing?.OperationId == options.OperationId.ToString("N"))
            {
                return existing;
            }
        }

        await EnsureAsync(response, cancellationToken);
        using var result = await http.ReadJsonAsync(response, cancellationToken);
        return GoogleEventMapper.Read(result.RootElement);
    }

    public async Task<ExternalCalendarEvent> UpdateEventAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
        ExternalCalendarEvent previous, UnifiedCalendarEvent calendarEvent, EventWriteOptions options,
        CancellationToken cancellationToken)
    {
        EnsureWritable(credentials, calendar);
        EnsureEditable(previous);
        var payload = GoogleEventMapper.Write(calendarEvent, calendar, options);
        // Preserve the extended property map supplied by the existing event; Google PATCH preserves omitted fields.
        if (previous.ProviderData is not null)
        {
            using var raw = JsonDocument.Parse(previous.ProviderData);
            var prior = raw.RootElement.Get("extendedProperties");
            var privateProperties = prior.Get("private");
            var values = privateProperties.ValueKind == JsonValueKind.Object
                ? privateProperties.EnumerateObject().ToDictionary(item => item.Name, item => item.Value.GetString())
                : new Dictionary<string, string?>(StringComparer.Ordinal);
            values["burmalstuOpId"] = options.OperationId.ToString("N");
            payload["extendedProperties"] = prior.Get("shared") is { ValueKind: JsonValueKind.Object } shared
                ? new { @private = values, shared = shared.Clone() }
                : (object)new { @private = values };
        }

        using var request = Request(HttpMethod.Patch, EventUrl(calendar, previous.Id) + "?sendUpdates=none", credentials, payload);
        request.Headers.TryAddWithoutValidation("If-Match", previous.ETag);
        using var response = await http.SendAsync(request, cancellationToken);
        await EnsureAsync(response, cancellationToken);
        using var result = await http.ReadJsonAsync(response, cancellationToken);
        return GoogleEventMapper.Read(result.RootElement);
    }

    public async Task DeleteEventAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
        ExternalCalendarEvent previous, CancellationToken cancellationToken)
    {
        EnsureWritable(credentials, calendar);
        EnsureEditable(previous);
        using var request = Request(HttpMethod.Delete, EventUrl(calendar, previous.Id) + "?sendUpdates=none", credentials);
        request.Headers.TryAddWithoutValidation("If-Match", previous.ETag);
        using var response = await http.SendAsync(request, cancellationToken);
        if (response.StatusCode is not (HttpStatusCode.NotFound or HttpStatusCode.Gone))
        {
            await EnsureAsync(response, cancellationToken);
        }
    }

    public async Task<WebhookSubscription> SubscribeAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
        Guid channelId, Uri callbackUrl, string verifier, CancellationToken cancellationToken)
    {
        if (callbackUrl.Scheme != "https")
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidInput);
        }

        using var request = Request(HttpMethod.Post, EventUrl(calendar) + "/watch", credentials,
            new
            {
                id = channelId.ToString("D"),
                type = "web_hook",
                address = callbackUrl.AbsoluteUri,
                token = verifier,
                @params = new { ttl = "604800" }
            });
        using var response = await http.SendAsync(request, cancellationToken);
        await EnsureAsync(response, cancellationToken);
        using var result = await http.ReadJsonAsync(response, cancellationToken);
        if (result.RootElement.Text("id") != channelId.ToString("D")
            || !long.TryParse(result.RootElement.Text("expiration"), NumberStyles.None, CultureInfo.InvariantCulture, out var expires)
            || expires < 0 || expires > DateTimeOffset.MaxValue.ToUnixTimeMilliseconds())
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
        }

        return new WebhookSubscription(channelId, result.RootElement.RequiredText("resourceId"),
            DateTimeOffset.FromUnixTimeMilliseconds(expires));
    }

    public async Task UnsubscribeAsync(DecryptedCredentials credentials, WebhookSubscription subscription,
        CancellationToken cancellationToken)
    {
        using var request = Request(HttpMethod.Post, Api + "/channels/stop", credentials,
            new { id = subscription.ChannelId.ToString("D"), resourceId = subscription.ResourceId });
        using var response = await http.SendAsync(request, cancellationToken);
        if (response.StatusCode is not (HttpStatusCode.NotFound or HttpStatusCode.Gone))
        {
            await EnsureAsync(response, cancellationToken);
        }
    }

    public WebhookNotification? ParseNotification(IReadOnlyDictionary<string, string> headers)
    {
        if (!Guid.TryParseExact(headers.GetValueOrDefault("X-Goog-Channel-ID"), "D", out var channelId)
            || headers.GetValueOrDefault("X-Goog-Resource-ID") is not { Length: > 0 and <= 255 } resourceId
            || headers.GetValueOrDefault("X-Goog-Channel-Token") is not { Length: 43 } verifier
            || !long.TryParse(headers.GetValueOrDefault("X-Goog-Message-Number"), NumberStyles.None, CultureInfo.InvariantCulture,
                out var number) || number <= 0
            || headers.GetValueOrDefault("X-Goog-Resource-State") is not ("sync" or "exists" or "not_exists"))
        {
            return null;
        }

        return new WebhookNotification(channelId, resourceId, verifier, number);
    }

    private async Task<CalendarDeltaPage> ReadEventsAsync(DecryptedCredentials credentials, ExternalCalendar calendar, string? cursor,
        string? pageToken, CancellationToken cancellationToken)
    {
        var url = QueryHelpers.AddQueryString(EventUrl(calendar), new Dictionary<string, string?>
        {
            ["showDeleted"] = "true",
            ["singleEvents"] = "false",
            ["maxResults"] = PageSize.ToString(CultureInfo.InvariantCulture),
            ["syncToken"] = cursor,
            ["pageToken"] = pageToken
        });
        using var request = Request(HttpMethod.Get, url, credentials);
        using var response = await http.SendAsync(request, cancellationToken);
        await EnsureAsync(response, cancellationToken, cursor is not null);
        using var result = await http.ReadJsonAsync(response, cancellationToken);
        var body = result.RootElement;
        var nextPage = body.Text("nextPageToken");
        var nextCursor = body.Text("nextSyncToken");
        if (nextPage is null && nextCursor is null)
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
        }

        return new CalendarDeltaPage(body.Items("items").Select(GoogleEventMapper.Read).ToArray(), nextPage, nextCursor);
    }

    private async Task EnsureAsync(HttpResponseMessage response, CancellationToken cancellationToken, bool cursor = false)
    {
        if (response.IsSuccessStatusCode)
        {
            return;
        }

        var rateLimited = false;
        if (response.StatusCode == HttpStatusCode.Forbidden)
        {
            using var problem = await http.ReadJsonAsync(response, cancellationToken);
            rateLimited = problem.RootElement.Get("error").Items("errors").Any(item =>
                item.Text("reason") is "rateLimitExceeded" or "userRateLimitExceeded" or "quotaExceeded" or "calendarUsageLimitsExceeded");
        }

        throw http.MapError(response, rateLimited, cursor);
    }

    private static ExternalCalendar ReadCalendar(JsonElement row, DecryptedCredentials credentials)
    {
        var access = row.Text("accessRole") switch
        {
            "owner" => CalendarAccessRole.Owner,
            "writer" => CalendarAccessRole.Writer,
            "reader" => CalendarAccessRole.Reader,
            _ => CalendarAccessRole.FreeBusy
        };
        var writable = access is CalendarAccessRole.Owner or CalendarAccessRole.Writer
            && credentials.Scopes.Contains(GoogleOAuthClient.WriteScope);
        var capabilities = new HashSet<ProviderCapability>();
        if (access != CalendarAccessRole.FreeBusy)
        {
            capabilities.UnionWith([ProviderCapability.CalendarRead, ProviderCapability.IncrementalSyncToken, ProviderCapability.WebhookPush]);
        }
        if (writable)
        {
            capabilities.UnionWith([ProviderCapability.CalendarWrite, ProviderCapability.AttendeeSilentUpdate]);
        }
        return new ExternalCalendar(row.RequiredText("id"), row.Text("summaryOverride") ?? row.RequiredText("summary"), access,
            row.Text("timeZone"), row.True("primary"), capabilities);
    }

    private static void EnsureWritable(DecryptedCredentials credentials, ExternalCalendar calendar)
    {
        if (!credentials.Scopes.Contains(GoogleOAuthClient.WriteScope)
            || calendar.AccessRole is not (CalendarAccessRole.Owner or CalendarAccessRole.Writer))
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.PermissionDenied);
        }
    }

    private static void EnsureEditable(ExternalCalendarEvent previous)
    {
        if (!previous.CanEdit || !EntityTagHeaderValue.TryParse(previous.ETag, out var tag) || tag.IsWeak || tag == EntityTagHeaderValue.Any)
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.Conflict);
        }
    }

    private static string EventUrl(ExternalCalendar calendar, string? eventId = null) =>
        $"{Api}/calendars/{Uri.EscapeDataString(calendar.Id)}/events"
        + (eventId is null ? "" : "/" + Uri.EscapeDataString(eventId));

    private static HttpRequestMessage Request(HttpMethod method, string uri, DecryptedCredentials credentials, object? body = null)
    {
        var token = credentials.AccessToken ?? throw ProviderHttp.Error(IntegrationErrorCategory.ReauthorizationRequired);
        var request = new HttpRequestMessage(method, uri);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body is not null)
        {
            request.Content = JsonContent.Create(body);
        }
        return request;
    }
}
