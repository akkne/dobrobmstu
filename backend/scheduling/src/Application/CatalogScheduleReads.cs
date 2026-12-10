using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Scheduling.Domain;
using Scheduling.Infrastructure;

namespace Scheduling.Application;

public sealed class CatalogScheduleReads(SchedulingDb db)
{
    public async Task<object> TeachersAsync(CancellationToken ct)
    {
        var teacherLists = await db.CatalogScheduleEntries.AsNoTracking().Select(x => x.Teachers).ToArrayAsync(ct);
        var names = teacherLists.SelectMany(x => x).Distinct(StringComparer.Ordinal).OrderBy(x => x, StringComparer.Ordinal).ToArray();
        return new { items = names.Select(name => new { id = TeacherId(name), displayName = name, department = "", disciplines = Array.Empty<string>(), officeRoomId = (string?)null }) };
    }

    public async Task<object> TeacherScheduleAsync(string id, Interval time, CancellationToken ct)
    {
        var entries = await db.CatalogScheduleEntries.AsNoTracking().Where(x => x.TeacherIds.Contains(id)).ToListAsync(ct);
        var items = entries.SelectMany(Expand).Where(x => x.StartsAt < time.End && time.Start < x.EndsAt)
            .OrderBy(x => x.StartsAt).ThenBy(x => x.Id).Select(x => new { id = x.Id, groupId = x.GroupName, title = x.Title, startsAt = x.StartsAt, endsAt = x.EndsAt, kind = Kind(x.Description), room = x.Location, teacher = string.Join(", ", x.Teachers), topic = x.Description, status = "scheduled" }).ToArray();
        return new { items };
    }

    public async Task<object> GroupScheduleAsync(string group, Interval time, CancellationToken ct)
    {
        var entries = await db.CatalogScheduleEntries.AsNoTracking().Where(x => x.GroupName == group || x.GroupUrlId == group).ToListAsync(ct);
        if (entries.Count == 0) throw Fault.Hidden();
        var items = entries.SelectMany(Expand).Where(x => x.StartsAt < time.End && time.Start < x.EndsAt)
            .OrderBy(x => x.StartsAt).ThenBy(x => x.Id).Select(x => new { id = x.Id, groupId = x.GroupName, title = x.Title, startsAt = x.StartsAt, endsAt = x.EndsAt, kind = Kind(x.Description), room = x.Location, teacher = x.Teachers.Length == 0 ? null : string.Join(", ", x.Teachers), topic = x.Description, status = "scheduled" }).ToArray();
        return new { items };
    }

    private static IEnumerable<Occurrence> Expand(CatalogScheduleEntry entry)
    {
        var rule = ParseRule(entry.Recurrence);
        var zone = TimeZoneInfo.FindSystemTimeZoneById(entry.TimeZoneId);
        var firstLocal = TimeZoneInfo.ConvertTime(entry.StartsAt, zone);
        var firstDate = firstLocal.Date;
        var lastDate = rule.Until ?? firstDate;
        var untilExclusive = lastDate.AddDays(1);
        for (var date = firstDate; date < untilExclusive; date = date.AddDays(7 * rule.Interval))
        {
            var localStart = date + firstLocal.TimeOfDay;
            var starts = new DateTimeOffset(localStart, zone.GetUtcOffset(localStart));
            var ends = starts + (entry.EndsAt - entry.StartsAt);
            yield return new Occurrence($"{entry.Id}:{date:yyyyMMdd}", entry.GroupName, entry.Title, starts, ends, entry.Location, entry.Description, entry.Teachers);
        }
    }

    private static (int Interval, DateTime? Until) ParseRule(string? rule)
    {
        if (string.IsNullOrWhiteSpace(rule)) return (1, null);
        var fields = rule.Split(';').Select(part => part.Split('=', 2)).Where(pair => pair.Length == 2).ToDictionary(pair => pair[0], pair => pair[1], StringComparer.OrdinalIgnoreCase);
        if (!fields.TryGetValue("FREQ", out var frequency) || !string.Equals(frequency, "WEEKLY", StringComparison.OrdinalIgnoreCase)) throw Fault.Invalid();
        var interval = fields.TryGetValue("INTERVAL", out var text) && int.TryParse(text, out var parsed) ? Math.Clamp(parsed, 1, 4) : 1;
        DateTime? until = fields.TryGetValue("UNTIL", out var untilText) && DateTime.TryParseExact(untilText, "yyyyMMdd", null, System.Globalization.DateTimeStyles.None, out var date) ? date : null;
        return (interval, until);
    }

    private static string Kind(string? description) => description?.Contains("лекц", StringComparison.OrdinalIgnoreCase) == true ? "lecture" : description?.Contains("практи", StringComparison.OrdinalIgnoreCase) == true ? "practice" : "seminar";
    private static string TeacherId(string name) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(name.Trim().ToLowerInvariant()))).ToLowerInvariant();
    private sealed record Occurrence(string Id, string GroupName, string Title, DateTimeOffset StartsAt, DateTimeOffset EndsAt, string? Location, string? Description, string[] Teachers);
}
