using System.Globalization;
using System.Text;
using System.Xml;
using Integrations.Application;
using Integrations.Application.Abstractions;
using Integrations.Domain;
using Microsoft.AspNetCore.WebUtilities;

namespace Integrations.Infrastructure.Providers.Apple;

internal sealed class IcsEventCodec(TimeProvider timeProvider)
{
    internal IReadOnlyList<ExternalCalendarEvent> Read(Uri resource, string? etag, string content)
    {
        if (Encoding.UTF8.GetByteCount(content) > 5 * 1024 * 1024)
        {
            throw Error(IntegrationErrorCategory.InvalidProviderResponse);
        }

        var document = IcsCalendarDocument.Parse(content);
        if (document.Events.Count == 0)
        {
            return [];
        }

        var uid = document.Events[0].Find("UID")?.Value;
        if (string.IsNullOrEmpty(uid) || document.Events.Any(block => block.Find("UID")?.Value != uid))
        {
            throw Error(IntegrationErrorCategory.InvalidProviderResponse);
        }

        var raw = Encoding.UTF8.GetBytes(content);
        var editable = document.Events.All(block => block.Find("ATTENDEE") is null && block.Find("ORGANIZER") is null);
        var items = document.Events.Select(block => ReadBlock(resource, etag, block, raw, editable)).ToArray();
        if (items.Select(item => item.Id).Distinct(StringComparer.Ordinal).Count() != items.Length)
        {
            throw Error(IntegrationErrorCategory.InvalidProviderResponse);
        }
        return items;
    }

    internal string Create(string uid, UnifiedCalendarEvent value, EventWriteOptions options)
    {
        if (value.RecurringMasterExternalId is not null)
        {
            throw Error(IntegrationErrorCategory.Unsupported);
        }
        var lines = new List<string> { "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Burmalstu//Calendar Integration//EN" };
        if (value.Time.IanaTimeZone is { } zone && TimeZoneInfo.TryFindSystemTimeZoneById(zone, out var zoneInfo))
        {
            lines.AddRange(WriteTimeZone(zoneInfo, value.Time.StartDateTime!.Value.Year));
        }
        lines.Add("BEGIN:VEVENT");
        lines.Add("UID:" + Escape(uid));
        lines.AddRange(WriteFields(value, options));
        lines.Add("END:VEVENT");
        lines.Add("END:VCALENDAR");
        return IcsCalendarDocument.Serialize(lines);
    }

    internal string Replace(ExternalCalendarEvent previous, UnifiedCalendarEvent? value, EventWriteOptions options)
    {
        if (!previous.CanEdit || previous.ProviderData is null)
        {
            throw Error(IntegrationErrorCategory.PermissionDenied);
        }
        var document = IcsCalendarDocument.Parse(Encoding.UTF8.GetString(previous.ProviderData));
        var resource = new Uri(ResourceOf(previous.Id));
        var selected = document.Events.SingleOrDefault(block => EventId(resource, block) == previous.Id)
            ?? throw Error(IntegrationErrorCategory.Conflict);
        if (value is null)
        {
            return IcsCalendarDocument.Serialize(document.Lines.Take(selected.Start).Concat(document.Lines.Skip(selected.End + 1)));
        }

        var newFields = WriteFields(value, options).ToArray();
        var replaced = newFields.Select(line => IcsProperty.Parse(line).Name).Concat(["DURATION", "RRULE", "RDATE", "EXDATE", "EXRULE"])
            .ToHashSet(StringComparer.Ordinal);
        var outside = document.Lines.Take(selected.Start + 1).Concat(newFields);
        var inside = document.Lines.Skip(selected.Start + 1).Take(selected.End - selected.Start - 1);
        var depth = 0;
        var kept = new List<string>();
        foreach (var line in inside)
        {
            var name = IcsProperty.Parse(line).Name;
            if (depth > 0 || !replaced.Contains(name))
            {
                kept.Add(line);
            }
            if (name == "BEGIN")
            {
                depth++;
            }
            else if (name == "END")
            {
                depth--;
            }
        }

        var documentLines = outside.Concat(kept).Concat(document.Lines.Skip(selected.End)).ToList();
        if (value.Time.IanaTimeZone is { } zone && TimeZoneInfo.TryFindSystemTimeZoneById(zone, out var zoneInfo)
            && !documentLines.Any(line => line == "TZID:" + zone))
        {
            documentLines.InsertRange(1, WriteTimeZone(zoneInfo, value.Time.StartDateTime!.Value.Year));
        }
        return IcsCalendarDocument.Serialize(documentLines);
    }

    internal static string ResourceOf(string eventId) => eventId.Split('#', 2)[0];

    private static ExternalCalendarEvent ReadBlock(Uri resource, string? etag, IcsEventBlock block, byte[] raw, bool canEdit)
    {
        var occurrence = block.Find("RECURRENCE-ID");
        var start = block.Find("DTSTART") ?? occurrence ?? throw Error(IntegrationErrorCategory.InvalidProviderResponse);
        var end = block.Find("DTEND");
        var recurrence = block.Properties.Where(item => item.Name is "RRULE" or "RDATE" or "EXDATE" or "EXRULE")
            .Select(item => item.Header + ":" + item.Value).ToArray();
        var original = occurrence is null ? null : ReadTime(occurrence, null, null);
        var status = block.Find("STATUS")?.Value.ToUpperInvariant() switch
        {
            "CANCELLED" => EventStatus.Cancelled,
            "TENTATIVE" => EventStatus.Tentative,
            _ => EventStatus.Confirmed
        };
        var value = new UnifiedCalendarEvent(
            Unescape(block.Find("SUMMARY")?.Value) ?? "", Unescape(block.Find("DESCRIPTION")?.Value), Unescape(block.Find("LOCATION")?.Value),
            ReadTime(start, end, block.Find("DURATION")?.Value), status, recurrence,
            occurrence is null ? null : resource.AbsoluteUri, original);
        if (!value.Time.IsValid())
        {
            throw Error(IntegrationErrorCategory.InvalidProviderResponse);
        }
        return new ExternalCalendarEvent(EventId(resource, block), etag, value, CanEdit: canEdit,
            ProviderData: raw, OperationId: block.Find("X-BURMALSTU-OPID")?.Value ?? block.Find("X-POTOK-OPID")?.Value, ResourceKey: resource.AbsoluteUri);
    }

    private static string EventId(Uri resource, IcsEventBlock block) => block.Find("RECURRENCE-ID") is { } occurrence
        ? resource.AbsoluteUri + "#r=" + WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(occurrence.Header + ":" + occurrence.Value))
        : resource.AbsoluteUri;

    private static EventTimeSpec ReadTime(IcsProperty start, IcsProperty? end, string? encodedDuration)
    {
        var duration = ReadDuration(encodedDuration);
        if (DateOnly.TryParseExact(start.Value, "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day))
        {
            if (end is not null && !DateOnly.TryParseExact(end.Value, "yyyyMMdd", CultureInfo.InvariantCulture,
                DateTimeStyles.None, out _))
            {
                throw Error(IntegrationErrorCategory.InvalidProviderResponse);
            }

            var last = end is null ? day.AddDays(duration?.Days ?? 1)
                : DateOnly.ParseExact(end.Value, "yyyyMMdd", CultureInfo.InvariantCulture);
            return new EventTimeSpec(day, last, null, null, null, null, null);
        }

        var begins = DateTimeValue(start);
        var ends = end is null ? begins.Add(duration ?? TimeSpan.Zero) : DateTimeValue(end);
        var startZone = start.Parameter("TZID");
        var endZone = end?.Parameter("TZID") ?? startZone;
        var utc = start.Value.EndsWith('Z');
        if (utc)
        {
            var endOffset = end is not null && !end.Value.EndsWith('Z') && endZone is not null
                ? ToOffset(ends, endZone) : new DateTimeOffset(ends, TimeSpan.Zero);
            return new EventTimeSpec(null, null, new DateTimeOffset(begins, TimeSpan.Zero), endOffset, null, null, null);
        }

        if (startZone is null)
        {
            return new EventTimeSpec(null, null, null, null, begins, ends, null);
        }

        return new EventTimeSpec(null, null, ToOffset(begins, startZone),
            end?.Value.EndsWith('Z') == true ? new DateTimeOffset(ends, TimeSpan.Zero) : ToOffset(ends, endZone!),
            null, null, startZone);
    }

    private static DateTime DateTimeValue(IcsProperty property) =>
        DateTime.TryParseExact(property.Value.TrimEnd('Z'), "yyyyMMdd'T'HHmmss", CultureInfo.InvariantCulture,
            DateTimeStyles.None, out var value) ? value : throw Error(IntegrationErrorCategory.InvalidProviderResponse);

    private static DateTimeOffset ToOffset(DateTime local, string zoneId) =>
        TimeZoneInfo.TryFindSystemTimeZoneById(zoneId, out var zone) ? CalendarTime.ToOffset(local, zone)
            : throw Error(IntegrationErrorCategory.Unsupported);

    private static TimeSpan? ReadDuration(string? duration)
    {
        if (duration is null)
        {
            return null;
        }
        if (duration.StartsWith('P') && duration.EndsWith('W')
            && int.TryParse(duration.AsSpan(1, duration.Length - 2), NumberStyles.None, CultureInfo.InvariantCulture, out var weeks)
            && weeks <= 5200)
        {
            return TimeSpan.FromDays(7 * weeks);
        }

        try
        {
            var value = XmlConvert.ToTimeSpan(duration);
            return value >= TimeSpan.Zero && value <= TimeSpan.FromDays(36600)
                ? value : throw Error(IntegrationErrorCategory.InvalidProviderResponse);
        }
        catch (FormatException)
        {
            throw Error(IntegrationErrorCategory.InvalidProviderResponse);
        }
    }

    private IEnumerable<string> WriteFields(UnifiedCalendarEvent value, EventWriteOptions options)
    {
        if (!value.Time.IsValid())
        {
            throw Error(IntegrationErrorCategory.InvalidInput);
        }

        yield return "DTSTAMP:" + timeProvider.GetUtcNow().ToString("yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture);
        yield return "SUMMARY:" + Escape(value.Title);
        yield return "DESCRIPTION:" + Escape(value.Description ?? "");
        yield return "LOCATION:" + Escape(value.Location ?? "");
        yield return "STATUS:" + value.Status.ToString().ToUpperInvariant();
        yield return "X-BURMALSTU-OPID:" + options.OperationId.ToString("N");
        yield return WriteTime("DTSTART", value.Time, end: false);
        yield return WriteTime("DTEND", value.Time, end: true);
        foreach (var line in value.Recurrence ?? [])
        {
            if (line.Contains('\r') || line.Contains('\n')
                || IcsProperty.Parse(line).Name is not ("RRULE" or "RDATE" or "EXDATE" or "EXRULE"))
            {
                throw Error(IntegrationErrorCategory.InvalidInput);
            }
            yield return line;
        }
    }

    private static string WriteTime(string property, EventTimeSpec time, bool end)
    {
        const string pattern = "yyyyMMdd'T'HHmmss";
        if (time.IsAllDay)
        {
            return property + ";VALUE=DATE:" + (end ? time.EndDateExclusive : time.StartDate)?.ToString("yyyyMMdd", CultureInfo.InvariantCulture);
        }
        if (time.IsFloatingTime)
        {
            return property + ":" + (end ? time.FloatingEnd : time.FloatingStart)?.ToString(pattern, CultureInfo.InvariantCulture);
        }

        var instant = (end ? time.EndDateTime : time.StartDateTime)!.Value;
        return time.IanaTimeZone is { } zone
            ? property + ";TZID=" + ValidateZone(zone) + ":" + instant.DateTime.ToString(pattern, CultureInfo.InvariantCulture)
            : property + ":" + instant.UtcDateTime.ToString(pattern, CultureInfo.InvariantCulture) + "Z";
    }

    private static IEnumerable<string> WriteTimeZone(TimeZoneInfo zone, int eventYear)
    {
        yield return "BEGIN:VTIMEZONE";
        yield return "TZID:" + ValidateZone(zone.Id);
        var startYear = Math.Max(2, eventYear - 1);
        var endYear = Math.Min(9998, eventYear + 10);
        var cursor = new DateTimeOffset(startYear, 1, 1, 0, 0, 0, TimeSpan.Zero);
        var end = new DateTimeOffset(endYear, 12, 31, 0, 0, 0, TimeSpan.Zero);
        var offset = zone.GetUtcOffset(cursor);
        foreach (var line in Observance(zone.IsDaylightSavingTime(cursor), cursor.DateTime + offset, offset, offset))
        {
            yield return line;
        }

        while (cursor < end)
        {
            var next = cursor.AddHours(24);
            var nextOffset = zone.GetUtcOffset(next);
            if (nextOffset != offset)
            {
                var transition = cursor;
                while (zone.GetUtcOffset(transition) == offset && transition < next)
                {
                    transition = transition.AddMinutes(1);
                }
                foreach (var line in Observance(zone.IsDaylightSavingTime(transition), transition.DateTime + offset, offset, nextOffset))
                {
                    yield return line;
                }
                offset = nextOffset;
            }
            cursor = next;
        }
        yield return "END:VTIMEZONE";
    }

    private static IEnumerable<string> Observance(bool dst, DateTime local, TimeSpan before, TimeSpan after)
    {
        var type = dst ? "DAYLIGHT" : "STANDARD";
        yield return "BEGIN:" + type;
        yield return "DTSTART:" + local.ToString("yyyyMMdd'T'HHmmss", CultureInfo.InvariantCulture);
        yield return "TZOFFSETFROM:" + FormatOffset(before);
        yield return "TZOFFSETTO:" + FormatOffset(after);
        yield return "END:" + type;
    }

    private static string FormatOffset(TimeSpan offset) =>
        (offset < TimeSpan.Zero ? "-" : "+") + offset.Duration().ToString(@"hhmm", CultureInfo.InvariantCulture);

    private static string ValidateZone(string zone) =>
        zone.All(character => char.IsAsciiLetterOrDigit(character) || character is '/' or '-' or '_' or '+')
            ? zone : throw Error(IntegrationErrorCategory.InvalidInput);

    private static string Escape(string value) => value.Replace("\\", "\\\\").Replace(";", "\\;").Replace(",", "\\,")
        .Replace("\r\n", "\\n").Replace("\r", "\\n").Replace("\n", "\\n");

    private static string? Unescape(string? value)
    {
        if (value is null)
        {
            return null;
        }
        var text = new StringBuilder(value.Length);
        for (var index = 0; index < value.Length; index++)
        {
            var character = value[index];
            if (character == '\\' && index + 1 < value.Length)
            {
                character = value[++index];
                character = character is 'n' or 'N' ? '\n' : character;
            }
            text.Append(character);
        }
        return text.ToString();
    }

    private static IntegrationException Error(IntegrationErrorCategory category) => ProviderHttp.Error(category);
}
