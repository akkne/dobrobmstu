namespace PersonalPlanner;

public sealed class SlotPlanner(PlanningRules rules, List<Period> busy, List<Period> study)
{
    public IReadOnlyList<Period> Allocate(Period range, int minutes, int limit)
    {
        var result = new List<Period>();
        foreach (var window in rules.Slots(range))
        {
            var next = window.Start;
            // Keep returned times on minute boundaries even when the horizon starts mid-minute.
            if (next.Ticks % TimeSpan.TicksPerMinute != 0)
                next = next.AddTicks(TimeSpan.TicksPerMinute - next.Ticks % TimeSpan.TicksPerMinute);
            var remainingDaily = rules.DailyOn(next) - rules.UsedMinutes(next, study);
            while (next < window.End && minutes > 0 && result.Count < limit)
            {
                var wanted = Math.Min(Math.Min(minutes, rules.Preferred), remainingDaily);
                if (wanted < rules.Minimum) break;
                var blocked = busy.Concat(study.Select(s => new Period(s.Start.AddMinutes(-rules.Break), s.End.AddMinutes(rules.Break))))
                    .Where(b => b.End > next && b.Start < window.End).OrderBy(b => b.Start).FirstOrDefault();
                var freeEnd = blocked == default ? window.End : blocked.Start;
                var duration = Math.Min(wanted, (int)Math.Floor((freeEnd - next).TotalMinutes));
                if (duration < rules.Minimum)
                {
                    if (blocked == default) break;
                    next = blocked.End;
                    continue;
                }
                var block = new Period(next, next.AddMinutes(duration));
                result.Add(block);
                study.Add(block);
                remainingDaily -= duration;
                minutes -= duration;
                next = block.End.AddMinutes(rules.Break);
            }
        }
        return result;
    }
}
