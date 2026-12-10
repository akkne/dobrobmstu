using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Domain;

namespace Integrations.Infrastructure.Providers.Google;

internal static partial class GoogleEventMapper
{
    internal static ExternalCalendarEvent Read(JsonElement element)
    {
        var id = element.RequiredText("id");
        var etag = element.Text("etag");
        var operation = element.Get("extendedProperties").Get("private").Text("burmalstuOpId")
            ?? element.Get("extendedProperties").Get("private").Text("potokOpId");
        var master = element.Text("recurringEventId");
        var cancelled = element.Text("status") == "cancelled";
        if (cancelled && master is null)
        {
            return new ExternalCalendarEvent(id, etag, null, IsDeleted: true, OperationId: operation);
        }

        var original = master is null ? null : ReadTime(element.Get("originalStartTime"), element.Get("originalStartTime"), point: true);
        var value = new UnifiedCalendarEvent(
            element.Text("summary") ?? "", element.Text("description"), element.Text("location"),
            cancelled && element.Get("start").ValueKind == JsonValueKind.Undefined ? original!
                : ReadTime(element.Get("start"), element.Get("end")),
            cancelled ? EventStatus.Cancelled : element.Text("status") == "tentative" ? EventStatus.Tentative : EventStatus.Confirmed,
            element.Items("recurrence").Select(line => line.ValueKind == JsonValueKind.String ? line.GetString()!
                : throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse)).ToArray(), master, original);
        var organizer = element.Get("organizer");
        var canEdit = (organizer.ValueKind == JsonValueKind.Undefined || organizer.True("self"))
            && element.Text("eventType") is null or "default" && !element.Items("attendees").Any();
        return new ExternalCalendarEvent(id, etag, value, CanEdit: canEdit,
            ProviderData: JsonSerializer.SerializeToUtf8Bytes(element), OperationId: operation);
    }

    internal static Dictionary<string, object?> Write(UnifiedCalendarEvent value, ExternalCalendar calendar,
        EventWriteOptions options)
    {
        if (!value.Time.IsValid() || value.RecurringMasterExternalId is not null && value.Recurrence is { Count: > 0 })
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidInput);
        }

        return new()
        {
            ["summary"] = value.Title,
            ["description"] = value.Description ?? "",
            ["location"] = value.Location ?? "",
            ["start"] = WriteTime(value.Time, calendar, end: false),
            ["end"] = WriteTime(value.Time, calendar, end: true),
            ["recurrence"] = value.Recurrence ?? [],
            ["status"] = value.Status.ToString().ToLowerInvariant(),
            ["extendedProperties"] = new { @private = new { burmalstuOpId = options.OperationId.ToString("N") } }
        };
    }

    private static EventTimeSpec ReadTime(JsonElement start, JsonElement end, bool point = false)
    {
        if (start.Text("date") is { } startDate && DateOnly.TryParseExact(startDate, "yyyy-MM-dd", CultureInfo.InvariantCulture,
                DateTimeStyles.None, out var day) && DateOnly.TryParseExact(end.Text("date"), "yyyy-MM-dd",
                CultureInfo.InvariantCulture, DateTimeStyles.None, out var last))
        {
            return new EventTimeSpec(day, point ? day.AddDays(1) : last, null, null, null, null, null);
        }

        var zone = start.Text("timeZone");
        return new EventTimeSpec(null, null, ReadDateTime(start, zone), ReadDateTime(end, zone), null, null, zone);
    }

    private static DateTimeOffset ReadDateTime(JsonElement endpoint, string? defaultZone)
    {
        var text = endpoint.RequiredText("dateTime");
        if (EndsWithOffset().IsMatch(text) && DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.None,
            out var instant))
        {
            return instant;
        }

        if (TimeZoneInfo.TryFindSystemTimeZoneById(endpoint.Text("timeZone") ?? defaultZone ?? "", out var zone)
            && DateTime.TryParseExact(text, ["yyyy-MM-dd'T'HH:mm:ss", "yyyy-MM-dd'T'HH:mm:ss.FFFFFFF"],
                CultureInfo.InvariantCulture, DateTimeStyles.None, out var wallTime))
        {
            return CalendarTime.ToOffset(wallTime, zone);
        }

        throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
    }

    private static object WriteTime(EventTimeSpec time, ExternalCalendar calendar, bool end)
    {
        if (time.IsAllDay)
        {
            return new { date = (end ? time.EndDateExclusive : time.StartDate)?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) };
        }

        var zoneId = time.IanaTimeZone ?? (time.IsFloatingTime ? calendar.TimeZone ?? "Europe/Moscow" : null);
        var value = end ? time.EndDateTime : time.StartDateTime;
        if (time.IsFloatingTime && TimeZoneInfo.TryFindSystemTimeZoneById(zoneId!, out var zone))
        {
            value = CalendarTime.ToOffset((end ? time.FloatingEnd : time.FloatingStart)!.Value, zone);
        }
        if (value is null)
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidInput);
        }

        var fields = new Dictionary<string, string> { ["dateTime"] = value.Value.ToString("O", CultureInfo.InvariantCulture) };
        if (zoneId is not null)
        {
            fields["timeZone"] = zoneId;
        }
        return fields;
    }

    [GeneratedRegex(@"(?:Z|[+-]\d{2}:\d{2})\z", RegexOptions.CultureInvariant)]
    private static partial Regex EndsWithOffset();
}
