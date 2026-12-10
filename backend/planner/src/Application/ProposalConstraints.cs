using System.Text.Json.Nodes;

namespace PersonalPlanner;

internal sealed record ProposalConstraints(List<Period> Busy, List<Period> Allowed, Dictionary<DateOnly, int> Daily, int? DefaultDaily)
{
    public static ProposalConstraints Parse(JsonObject input, Period horizon, TimeZoneInfo zone)
    {
        List<Period> Periods(string key)
        {
            if (!input.ContainsKey(key)) return [];
            return input.Array(key, 12).Select(node =>
            {
                var item = node as JsonObject ?? throw PlannerError.Invalid(key);
                item.Only("startsAt", "endsAt");
                var p = Input.Range(item.Instant("startsAt"), item.Instant("endsAt"), 2);
                if (!p.Intersects(horizon)) throw PlannerError.Invalid(key);
                return new Period(p.Start > horizon.Start ? p.Start : horizon.Start, p.End < horizon.End ? p.End : horizon.End);
            }).OrderBy(x => x.Start).ToList();
        }

        var busy = Periods("additionalBusyIntervals");
        var allowed = Periods("allowedWindows");
        var mergedWindows = new List<Period>();
        foreach (var window in allowed)
        {
            if (mergedWindows.Count > 0 && window.Start <= mergedWindows[^1].End)
            {
                var last = mergedWindows[^1];
                mergedWindows[^1] = new(last.Start, last.End > window.End ? last.End : window.End);
            }
            else mergedWindows.Add(window);
        }

        var daily = new Dictionary<DateOnly, int>();
        int? defaultDaily = null;
        if (input.ContainsKey("dailyLimits"))
        {
            var first = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(horizon.Start, zone).DateTime);
            var last = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(horizon.End.AddTicks(-1), zone).DateTime);
            foreach (var node in input.Array("dailyLimits", 12))
            {
                var item = node as JsonObject ?? throw PlannerError.Invalid("dailyLimits");
                item.Only("date", "minutes");
                var minutes = item.Number("minutes", 0, 1440);
                if (item["date"] is null)
                {
                    if (defaultDaily.HasValue) throw PlannerError.Invalid("dailyLimits");
                    defaultDaily = minutes;
                    continue;
                }
                var date = item.Date("date");
                if (date < first || date > last || !daily.TryAdd(date, minutes)) throw PlannerError.Invalid("dailyLimits");
            }
        }
        return new(busy, mergedWindows, daily, defaultDaily);
    }

    public PlanningRules Apply(PlanningRules rules) => rules with
    {
        TemporaryWindows = Allowed,
        TemporaryDaily = Daily,
        TemporaryDefaultDaily = DefaultDaily
    };
}
