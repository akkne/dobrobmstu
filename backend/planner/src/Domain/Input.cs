using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace PersonalPlanner;

public static class Input
{
    public static JsonObject Object(this JsonObject body, string key) => body[key] as JsonObject ?? throw PlannerError.Invalid(key);
    public static JsonArray Array(this JsonObject body, string key, int limit)
    {
        if (body[key] is not JsonArray list || list.Count > limit) throw PlannerError.Invalid(key);
        return list;
    }

    public static void Only(this JsonObject body, params string[] keys)
    {
        foreach (var field in body)
            if (!keys.Contains(field.Key, StringComparer.Ordinal)) throw PlannerError.Invalid(field.Key);
    }

    public static string Text(this JsonObject body, string key, int max = 200)
    {
        if (body[key] is not JsonValue v || !v.TryGetValue<string>(out var s) ||
            string.IsNullOrWhiteSpace(s) || s.Length > max) throw PlannerError.Invalid(key);
        return s;
    }

    public static string Identifier(this JsonObject body, string key) => Identifier(body.Text(key, 128), key);

    public static string Identifier(string s, string key)
    {
        return s.Length is > 0 and <= 128 && s.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_') ? s : throw PlannerError.Invalid(key);
    }

    public static Guid Uuid(this JsonObject body, string key) =>
        Guid.TryParse(body.Text(key), out var id) && id != Guid.Empty ? id : throw PlannerError.Invalid(key);

    public static int Number(this JsonObject body, string key, int min, int max)
    {
        if (body[key] is not JsonValue v || !v.TryGetValue<int>(out var n) || n < min || n > max) throw PlannerError.Invalid(key);
        return n;
    }

    public static bool Flag(this JsonObject body, string key) =>
        body[key] is JsonValue v && v.TryGetValue<bool>(out var b) ? b : throw PlannerError.Invalid(key);

    public static string Choice(this JsonObject body, string key, params string[] choices)
    {
        var value = body.Text(key);
        return choices.Contains(value) ? value : throw PlannerError.Invalid(key);
    }

    public static DateTimeOffset Instant(string? value, string field)
    {
        if (value is null || !Regex.IsMatch(value, @"(Z|[+-]\d\d:\d\d)\z") ||
            !DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.None, out var time) ||
            time.Year is < 1900 or > 2200) throw PlannerError.Invalid(field);
        return time.ToUniversalTime();
    }

    public static DateTimeOffset Instant(this JsonObject body, string key) => Instant(body.Text(key), key);
    public static string Stamp(this DateTimeOffset time) => time.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture);

    public static Period Range(DateTimeOffset start, DateTimeOffset end, int maxDays = 366)
    {
        if (start >= end || end - start > TimeSpan.FromDays(maxDays)) throw PlannerError.Invalid("interval");
        return new(start, end);
    }

    public static TimeZoneInfo Zone(this JsonObject body)
    {
        var id = body.Text("timeZone", 100);
        if (!TimeZoneInfo.TryFindSystemTimeZoneById(id, out var zone)) throw PlannerError.Invalid("timeZone");
        return zone;
    }

    public static DateOnly Date(this JsonObject body, string key) =>
        DateOnly.TryParseExact(body.Text(key), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
            && d.Year is >= 1900 and <= 2200 ? d : throw PlannerError.Invalid(key);

    public static DateTimeOffset Local(DateOnly day, TimeOnly time, TimeZoneInfo zone)
    {
        var local = day.ToDateTime(time);
        // Roll a nonexistent local wall time forward across the daylight-saving gap.
        while (zone.IsInvalidTime(local)) local = local.AddMinutes(1);
        return TimeZoneInfo.ConvertTimeToUtc(local, zone);
    }

    public static DateTimeOffset? Due(JsonObject body)
    {
        if (body["due"] is null) return null;
        var due = body.Object("due");
        var zone = due.Zone();
        if (due.Choice("kind", "date", "dateTime") == "date")
        {
            due.Only("kind", "date", "timeZone");
            return Local(due.Date("date").AddDays(1), TimeOnly.MinValue, zone);
        }
        due.Only("kind", "at", "timeZone");
        return due.Instant("at");
    }

    public static Period Interval(JsonObject item)
    {
        if (item.Choice("kind", "timed", "allDay") == "timed")
        {
            item.Only("kind", "startsAt", "endsAt");
            return Range(item.Instant("startsAt"), item.Instant("endsAt"));
        }
        item.Only("kind", "startDate", "endDateExclusive", "timeZone");
        var zone = item.Zone();
        return Range(Local(item.Date("startDate"), TimeOnly.MinValue, zone), Local(item.Date("endDateExclusive"), TimeOnly.MinValue, zone));
    }

    public static void Revision(this JsonObject body, long expected)
    {
        if (body["revision"] is not JsonValue v || !v.TryGetValue<long>(out var actual)) throw PlannerError.Invalid("revision");
        if (actual != expected) throw PlannerError.Stale();
    }

    public static JsonObject Merge(JsonObject original, JsonObject patch)
    {
        foreach (var (key, value) in patch)
            if (key != "revision") original[key] = value?.DeepClone();
        return original;
    }

    public static JsonObject Json(object value) => JsonSerializer.SerializeToNode(value, JsonSerializerOptions.Web)!.AsObject();
}
