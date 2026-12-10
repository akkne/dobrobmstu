using System.Net;
using System.Net.Http.Headers;
using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Domain;
using static Integrations.Infrastructure.Providers.Apple.CalDavXml;

namespace Integrations.Infrastructure.Providers.Apple;

internal sealed partial class AppleCalDavProvider(ProviderHttp http, IcsEventCodec codec) :
    ICredentialInteractiveProvider, ICalendarListProvider, ICalendarReadProvider, ICalendarIncrementalSyncProvider, ICalendarWriteProvider
{
    internal const string Key = "apple_icloud";
    private static readonly HttpMethod PropFindMethod = new("PROPFIND");
    private static readonly HttpMethod ReportMethod = new("REPORT");

    public ProviderDescriptor Descriptor { get; } = new(Key, ProviderCategory.Calendar, AuthKind.AppSpecificPassword,
        "Календарь iCloud", "Apple iCloud Calendar", IsBeta: true);

    public ProviderCapabilities Capabilities { get; } = new(
        [ProviderCapability.CalendarList, ProviderCapability.CalendarRead, ProviderCapability.CalendarWrite,
            ProviderCapability.IncrementalSyncToken, ProviderCapability.CollectionTagPolling], 500, TimeSpan.FromMinutes(15));

    public async Task<ProviderAuthorization> AuthenticateAndDiscoverAsync(InteractiveCredentialInput input,
        CancellationToken cancellationToken)
    {
        var account = input.AccountName.Trim();
        var password = input.AppSpecificPassword;
        if (password.Length == 16)
        {
            password = string.Join("-", password[..4], password[4..8], password[8..12], password[12..]);
        }
        if (account.Length is 0 or > 254 || !MailAddress.TryCreate(account, out var address) || address.Address != account
            || !AppPassword().IsMatch(password))
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidInput);
        }

        var initial = new DecryptedCredentials { AccountName = account, AppSpecificPassword = password };
        var root = await DiscoveryAsync(AppleCalendarNetwork.DiscoveryEndpoint, initial,
            PropFind(Dav + "current-user-principal"), 0, cancellationToken);
        var principal = RequiredHref(root.Body, Dav + "current-user-principal", root.Uri);
        var credentials = new DecryptedCredentials
        {
            AccountName = account,
            AppSpecificPassword = password,
            PrincipalUrl = principal
        };
        var calendars = await ListCalendarsAsync(credentials, null, cancellationToken);
        return new ProviderAuthorization(principal.AbsolutePath, account, credentials, calendars.Items);
    }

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
        var principal = credentials.PrincipalUrl ?? throw ProviderHttp.Error(IntegrationErrorCategory.ReauthorizationRequired);
        var result = await DiscoveryAsync(principal, credentials, PropFind(Cal + "calendar-home-set"), 0, cancellationToken);
        var home = RequiredHref(result.Body, Cal + "calendar-home-set", result.Uri);
        var calendars = await DiscoveryAsync(home, credentials, PropFind(Dav + "displayname", Dav + "resourcetype",
            Dav + "current-user-privilege-set", Dav + "supported-report-set", Cal + "supported-calendar-component-set",
            CalendarServer + "getctag"), 1, cancellationToken);
        var items = Responses(calendars.Body).Where(row => Property(row, Dav + "resourcetype")?.Element(Cal + "calendar") is not null)
            .Where(row => Property(row, Cal + "supported-calendar-component-set") is not { } set
                || set.Elements(Cal + "comp").Any(component => (string?)component.Attribute("name") == "VEVENT"))
            .Select(row => ReadCalendar(calendars.Uri, row)).ToArray();
        return new CalendarListPage(items);
    }

    public async Task<CalendarDeltaPage> ListEventsAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
        string? pageToken, CancellationToken cancellationToken)
    {
        var uri = CalendarUri(calendar);
        var cursor = await ReadCursorAsync(credentials, calendar, uri, cancellationToken);

        var query = new XElement(Cal + "calendar-query", new XElement(Dav + "prop",
            new XElement(Dav + "getetag"), new XElement(Cal + "calendar-data")),
            new XElement(Cal + "filter", new XElement(Cal + "comp-filter", new XAttribute("name", "VCALENDAR"),
                new XElement(Cal + "comp-filter", new XAttribute("name", "VEVENT")))));
        using var request = Request(ReportMethod, uri, credentials, query, 1);
        using var responseMessage = await http.SendAsync(request, cancellationToken);
        var body = await MultiStatusAsync(responseMessage, cancellationToken);
        var items = new List<ExternalCalendarEvent>();
        foreach (var row in Responses(body))
        {
            if (Property(row, Cal + "calendar-data") is not { } data)
            {
                throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
            }

            var target = AppleCalendarNetwork.CollectionResource(uri, Href(row));
            items.AddRange(codec.Read(target, Property(row, Dav + "getetag")?.Value, data.Value));
        }
        return new CalendarDeltaPage(items, NextCursor: cursor);
    }

    public async Task<CalendarDeltaPage> SyncIncrementalAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
        string cursor, string? pageToken, CancellationToken cancellationToken)
    {
        var uri = CalendarUri(calendar);
        if (cursor.StartsWith("ctag:", StringComparison.Ordinal))
        {
            if (await ReadCursorAsync(credentials, calendar, uri, cancellationToken) == cursor)
            {
                return new CalendarDeltaPage([], NextCursor: cursor);
            }
            throw ProviderHttp.Error(IntegrationErrorCategory.CursorExpired);
        }
        if (calendar.Capabilities?.Contains(ProviderCapability.IncrementalSyncToken) != true
            || !cursor.StartsWith("sync:", StringComparison.Ordinal))
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.CursorExpired);
        }

        var query = new XElement(Dav + "sync-collection", new XElement(Dav + "sync-token", cursor[5..]),
            new XElement(Dav + "sync-level", "1"), new XElement(Dav + "prop", new XElement(Dav + "getetag")));
        using var request = Request(ReportMethod, uri, credentials, query, 1);
        using var response = await http.SendAsync(request, cancellationToken);
        if (response.StatusCode is HttpStatusCode.Conflict or HttpStatusCode.Gone)
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.CursorExpired);
        }
        if (response.StatusCode == HttpStatusCode.Forbidden)
        {
            var error = await ReadAsync(response, cancellationToken);
            if (error.Element(Dav + "valid-sync-token") is not null)
            {
                throw ProviderHttp.Error(IntegrationErrorCategory.CursorExpired);
            }
        }

        var body = await MultiStatusAsync(response, cancellationToken);
        var next = body.Element(Dav + "sync-token")?.Value;
        if (string.IsNullOrEmpty(next))
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
        }
        var items = new List<ExternalCalendarEvent>();
        var resourceKeys = new List<string>();
        var changed = new HashSet<Uri>();
        foreach (var row in Responses(body))
        {
            if (HasStatus(row, 507))
            {
                throw ProviderHttp.Error(IntegrationErrorCategory.CursorExpired);
            }
            var target = AppleCalendarNetwork.CollectionResource(uri, Href(row));
            resourceKeys.Add(target.AbsoluteUri);
            if (!HasStatus(row, 404) && !HasStatus(row, 410))
            {
                changed.Add(target);
            }
        }

        foreach (var group in changed.Chunk(50))
        {
            await ReadGroupAsync(credentials, uri, group, items, cancellationToken);
        }
        return new CalendarDeltaPage(items, NextCursor: "sync:" + next, ReconciledResourceKeys: resourceKeys);
    }

    public async Task<ExternalCalendarEvent?> GetEventAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
        string externalEventId, CancellationToken cancellationToken)
    {
        var target = AppleCalendarNetwork.CollectionResource(CalendarUri(calendar), IcsEventCodec.ResourceOf(externalEventId));
        var events = await GetResourceAsync(credentials, target, cancellationToken);
        return events.SingleOrDefault(value => value.Id == externalEventId);
    }

    public string CreateExternalId(ExternalCalendar calendar, EventWriteOptions options)
    {
        var destination = CalendarUri(calendar);
        var name = Convert.ToHexStringLower(SHA256.HashData(Encoding.ASCII.GetBytes($"{options.TargetId:N}:{options.IntegrationEntityId:N}")));
        return AppleCalendarNetwork.CollectionResource(destination, name + ".ics").AbsoluteUri;
    }

    public async Task<ExternalCalendarEvent> CreateEventAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
        UnifiedCalendarEvent calendarEvent, EventWriteOptions options, CancellationToken cancellationToken)
    {
        EnsureWritable(calendar);
        var id = CreateExternalId(calendar, options);
        var uri = new Uri(id);
        var uid = Path.GetFileNameWithoutExtension(uri.AbsolutePath) + "@burmalstu";
        using var request = Request(HttpMethod.Put, uri, credentials);
        request.Headers.IfNoneMatch.Add(EntityTagHeaderValue.Any);
        request.Content = CalendarContent(codec.Create(uid, calendarEvent, options));
        using var response = await http.SendAsync(request, cancellationToken);
        if (response.StatusCode is HttpStatusCode.Conflict or HttpStatusCode.PreconditionFailed)
        {
            var previous = await GetEventAsync(credentials, calendar, id, cancellationToken);
            if (previous?.OperationId == options.OperationId.ToString("N"))
            {
                return previous;
            }
        }

        EnsureSuccess(response);
        return await ConfirmAsync(credentials, calendar, id, cancellationToken);
    }

    public async Task<ExternalCalendarEvent> UpdateEventAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
        ExternalCalendarEvent previous, UnifiedCalendarEvent calendarEvent, EventWriteOptions options,
        CancellationToken cancellationToken)
    {
        EnsureWritable(calendar);
        var tag = EditableTag(previous);
        var target = AppleCalendarNetwork.CollectionResource(CalendarUri(calendar), IcsEventCodec.ResourceOf(previous.Id));
        using var request = Request(HttpMethod.Put, target, credentials);
        request.Headers.IfMatch.Add(tag);
        request.Content = CalendarContent(codec.Replace(previous, calendarEvent, options));
        using var response = await http.SendAsync(request, cancellationToken);
        EnsureSuccess(response);
        return await ConfirmAsync(credentials, calendar, previous.Id, cancellationToken);
    }

    public async Task DeleteEventAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
        ExternalCalendarEvent previous, CancellationToken cancellationToken)
    {
        EnsureWritable(calendar);
        var tag = EditableTag(previous);
        var target = AppleCalendarNetwork.CollectionResource(CalendarUri(calendar), IcsEventCodec.ResourceOf(previous.Id));
        if (previous.Id != target.AbsoluteUri)
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.Unsupported);
        }

        using var request = Request(HttpMethod.Delete, target, credentials);
        request.Headers.IfMatch.Add(tag);
        using var response = await http.SendAsync(request, cancellationToken);
        if (response.StatusCode != HttpStatusCode.NotFound && response.StatusCode != HttpStatusCode.Gone)
        {
            EnsureSuccess(response);
        }
    }

    private async Task<string?> ReadCursorAsync(DecryptedCredentials credentials, ExternalCalendar calendar, Uri uri,
        CancellationToken cancellationToken)
    {
        if (calendar.Capabilities?.Contains(ProviderCapability.IncrementalSyncToken) != true
            && calendar.Capabilities?.Contains(ProviderCapability.CollectionTagPolling) != true)
        {
            return null;
        }

        var reply = await DiscoveryAsync(uri, credentials, PropFind(Dav + "sync-token", CalendarServer + "getctag"), 0,
            cancellationToken);
        foreach (var row in Responses(reply.Body))
        {
            if (calendar.Capabilities?.Contains(ProviderCapability.IncrementalSyncToken) == true
                && Property(row, Dav + "sync-token")?.Value is { Length: > 0 } token)
            {
                return "sync:" + token;
            }
            if (Property(row, CalendarServer + "getctag")?.Value is { Length: > 0 } tag)
            {
                return "ctag:" + tag;
            }
        }
        return null;
    }

    private async Task ReadGroupAsync(DecryptedCredentials credentials, Uri collection, Uri[] group, List<ExternalCalendarEvent> items,
        CancellationToken cancellationToken)
    {
        var query = new XElement(Cal + "calendar-multiget", new XElement(Dav + "prop",
            new XElement(Dav + "getetag"), new XElement(Cal + "calendar-data")),
            group.Select(resource => new XElement(Dav + "href", resource.AbsolutePath)));
        using var request = Request(ReportMethod, collection, credentials, query, 1);
        using var response = await http.SendAsync(request, cancellationToken);
        var body = await MultiStatusAsync(response, cancellationToken);
        var remaining = group.ToHashSet();
        foreach (var row in Responses(body))
        {
            var target = AppleCalendarNetwork.CollectionResource(collection, Href(row));
            if (!remaining.Remove(target))
            {
                throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
            }
            if (HasStatus(row, 404) || HasStatus(row, 410))
            {
                continue;
            }

            var data = Property(row, Cal + "calendar-data")?.Value
                ?? throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
            items.AddRange(codec.Read(target, Property(row, Dav + "getetag")?.Value, data));
        }
        if (remaining.Count != 0)
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
        }
    }

    private async Task<(Uri Uri, XElement Body)> DiscoveryAsync(Uri uri, DecryptedCredentials credentials,
        XElement query, int depth, CancellationToken cancellationToken)
    {
        for (var hop = 0; hop < 4; hop++)
        {
            using var request = Request(PropFindMethod, uri, credentials, query, depth);
            using var response = await http.SendAsync(request, cancellationToken);
            if (response.StatusCode is HttpStatusCode.MovedPermanently or HttpStatusCode.Found
                or HttpStatusCode.TemporaryRedirect or HttpStatusCode.PermanentRedirect)
            {
                uri = AppleCalendarNetwork.Resolve(uri, response.Headers.Location?.OriginalString ?? "");
                continue;
            }

            return (uri, await MultiStatusAsync(response, cancellationToken));
        }
        throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
    }

    private async Task<XElement> MultiStatusAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        EnsureSuccess(response);
        if (response.StatusCode != HttpStatusCode.MultiStatus)
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
        }
        return await ReadAsync(response, cancellationToken);
    }

    private async Task<IReadOnlyList<ExternalCalendarEvent>> GetResourceAsync(DecryptedCredentials credentials, Uri uri,
        CancellationToken cancellationToken)
    {
        using var request = Request(HttpMethod.Get, uri, credentials);
        using var response = await http.SendAsync(request, cancellationToken);
        if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone)
        {
            return [];
        }
        EnsureSuccess(response);
        var content = await response.Content.ReadAsStringAsync(cancellationToken);
        return codec.Read(uri, response.Headers.ETag?.ToString(), content);
    }

    private async Task<ExternalCalendarEvent> ConfirmAsync(DecryptedCredentials credentials, ExternalCalendar calendar,
        string id, CancellationToken cancellationToken) =>
        await GetEventAsync(credentials, calendar, id, cancellationToken) ?? throw ProviderHttp.Error(IntegrationErrorCategory.Transient);

    private void EnsureSuccess(HttpResponseMessage response)
    {
        if (!response.IsSuccessStatusCode)
        {
            throw http.MapError(response);
        }
    }

    private static ExternalCalendar ReadCalendar(Uri origin, XElement response)
    {
        var uri = AppleCalendarNetwork.Resolve(origin, Href(response));
        var canonical = uri.AbsoluteUri.EndsWith('/') ? uri.AbsoluteUri : uri.AbsoluteUri + "/";
        var privileges = Property(response, Dav + "current-user-privilege-set")?.Descendants(Dav + "privilege")
            .SelectMany(privilege => privilege.Elements()).Select(privilege => privilege.Name).ToHashSet() ?? [];
        var writable = privileges.Contains(Dav + "all") || privileges.Contains(Dav + "write")
            || (privileges.Contains(Dav + "write-content") && privileges.Contains(Dav + "bind") && privileges.Contains(Dav + "unbind"));
        var features = new HashSet<ProviderCapability> { ProviderCapability.CalendarRead };
        if (writable)
        {
            features.Add(ProviderCapability.CalendarWrite);
        }
        if (Property(response, Dav + "supported-report-set")?.Descendants(Dav + "sync-collection").Any() == true)
        {
            features.Add(ProviderCapability.IncrementalSyncToken);
        }
        if (Property(response, CalendarServer + "getctag") is not null)
        {
            features.Add(ProviderCapability.CollectionTagPolling);
        }
        return new ExternalCalendar(canonical, Property(response, Dav + "displayname")?.Value ?? "iCloud",
            writable ? CalendarAccessRole.Writer : CalendarAccessRole.Reader, Capabilities: features);
    }

    private static Uri RequiredHref(XElement body, XName property, Uri origin) =>
        AppleCalendarNetwork.Resolve(origin, Responses(body).Select(row => Property(row, property)?.Element(Dav + "href")?.Value)
            .FirstOrDefault(value => value is not null) ?? "");

    private static Uri CalendarUri(ExternalCalendar calendar) =>
        Uri.TryCreate(calendar.Id, UriKind.Absolute, out var url) && url.AbsolutePath.EndsWith('/')
            ? AppleCalendarNetwork.Validate(url) : throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);

    private static HttpRequestMessage Request(HttpMethod method, Uri uri, DecryptedCredentials credentials,
        XElement? body = null, int? depth = null)
    {
        var target = AppleCalendarNetwork.Validate(uri);
        if (credentials.AccountName is not { } account || credentials.AppSpecificPassword is not { } password)
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.ReauthorizationRequired);
        }

        var request = new HttpRequestMessage(method, target);
        var bytes = Encoding.UTF8.GetBytes($"{account}:{password}");
        try
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(bytes));
        }
        finally
        {
            CryptographicOperations.ZeroMemory(bytes);
        }
        if (body is not null)
        {
            request.Content = new StringContent(body.ToString(SaveOptions.DisableFormatting), Encoding.UTF8, "application/xml");
        }
        if (depth is { } level)
        {
            request.Headers.Add("Depth", level == 0 ? "0" : "1");
        }
        return request;
    }

    private static EntityTagHeaderValue EditableTag(ExternalCalendarEvent previous) =>
        previous.CanEdit && EntityTagHeaderValue.TryParse(previous.ETag, out var tag) && !tag.IsWeak && tag != EntityTagHeaderValue.Any
            ? tag : throw ProviderHttp.Error(IntegrationErrorCategory.Conflict);

    private static void EnsureWritable(ExternalCalendar calendar)
    {
        if (calendar.AccessRole is not (CalendarAccessRole.Owner or CalendarAccessRole.Writer))
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.PermissionDenied);
        }
    }

    private static StringContent CalendarContent(string content) => new(content, Encoding.UTF8, "text/calendar");

    [GeneratedRegex(@"\A[a-z0-9]{4}(?:-[a-z0-9]{4}){3}\z", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex AppPassword();
}
