using System.Globalization;
using System.Text.Json.Nodes;

namespace PersonalPlanner;

public sealed record PlanningRules(TimeZoneInfo Zone, WeeklyWindow[] Windows, int Preferred, int Minimum, int Break, int Daily)
{
    public IReadOnlyList<Period> TemporaryWindows { get; init; } = [];
    public IReadOnlyDictionary<DateOnly, int> TemporaryDaily { get; init; } = new Dictionary<DateOnly, int>();
    public int? TemporaryDefaultDaily { get; init; }

    public int DailyOn(DateTimeOffset instant)
    {
        var date = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(instant, Zone).DateTime);
        return Math.Min(Math.Min(Daily, TemporaryDefaultDaily ?? Daily), TemporaryDaily.GetValueOrDefault(date, Daily));
    }

    public bool Allows(Period slot) => Slots(slot).Any(window => window == slot);

    public static JsonObject Defaults() => Input.Json(new
    {
        timeZone = "UTC",
        weeklyWindows = Enumerable.Range(1, 7).Select(day => new { dayOfWeek = day, start = "09:00", end = "18:00" }),
        preferredBlockMinutes = 45,
        minBlockMinutes = 15,
        breakMinutes = 10,
        maxStudyMinutesPerDay = 180
    });

    public static PlanningRules Parse(JsonObject fields)
    {
        var preferred = fields.Number("preferredBlockMinutes", 1, 720);
        var minimum = fields.Number("minBlockMinutes", 1, preferred);
        var windows = fields.Array("weeklyWindows", 56).Select(node =>
        {
            var w = node as JsonObject ?? throw PlannerError.Invalid("weeklyWindows");
            w.Only("dayOfWeek", "start", "end");
            if (!TimeOnly.TryParseExact(w.Text("start"), "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var start) ||
                !TimeOnly.TryParseExact(w.Text("end"), "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out var end) || start >= end)
                throw PlannerError.Invalid("weeklyWindows");
            return new WeeklyWindow(w.Number("dayOfWeek", 1, 7), start, end);
        }).OrderBy(w => w.DayOfWeek).ThenBy(w => w.Start).ToArray();
        for (var i = 1; i < windows.Length; i++)
            if (windows[i].DayOfWeek == windows[i - 1].DayOfWeek && windows[i].Start < windows[i - 1].End)
                throw PlannerError.Invalid("weeklyWindows");
        return new(fields.Zone(), windows, preferred, minimum, fields.Number("breakMinutes", 0, 180), fields.Number("maxStudyMinutesPerDay", minimum, 1440));
    }

    public IEnumerable<Period> Slots(Period range)
    {
        var first = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(range.Start, Zone).DateTime);
        var last = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(range.End, Zone).DateTime);
        for (var day = first; day <= last; day = day.AddDays(1))
        {
            var weekday = ((int)day.DayOfWeek + 6) % 7 + 1;
            foreach (var window in Windows.Where(w => w.DayOfWeek == weekday))
            {
                var start = Input.Local(day, window.Start, Zone);
                var end = Input.Local(day, window.End, Zone);
                var clipped = new Period(start > range.Start ? start : range.Start, end < range.End ? end : range.End);
                if (clipped.Start >= clipped.End) continue;
                if (TemporaryWindows.Count == 0)
                {
                    yield return clipped;
                    continue;
                }
                foreach (var allowed in TemporaryWindows.Where(x => x.Intersects(clipped)))
                    yield return new(allowed.Start > clipped.Start ? allowed.Start : clipped.Start,
                        allowed.End < clipped.End ? allowed.End : clipped.End);
            }
        }
    }

    public int UsedMinutes(DateTimeOffset at, IEnumerable<Period> blocks)
    {
        var day = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(at, Zone).DateTime);
        var start = Input.Local(day, TimeOnly.MinValue, Zone);
        var end = Input.Local(day.AddDays(1), TimeOnly.MinValue, Zone);
        return (int)Math.Ceiling(blocks.Where(b => b.Start < end && b.End > start).Sum(b =>
            ((b.End < end ? b.End : end) - (b.Start > start ? b.Start : start)).TotalMinutes));
    }
}
