namespace PersonalPlanner;

public static class WorkloadRules
{
    private static readonly string[] Categories = ["homework", "prep", "other"];
    private static readonly string[] Priorities = ["high", "normal", "low"];

    public static DateOnly Day(DateTimeOffset value, TimeZoneInfo zone) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(value, zone).DateTime);

    public static DateTimeOffset Midnight(DateOnly day, TimeZoneInfo zone) => Input.Local(day, TimeOnly.MinValue, zone);

    public static int MinutesWithin(Period item, Period range)
    {
        var start = item.Start > range.Start ? item.Start : range.Start;
        var end = item.End < range.End ? item.End : range.End;
        return end > start ? (int)Math.Floor((end - start).TotalMinutes) : 0;
    }

    private static int Round(double value) => (int)Math.Round(value, MidpointRounding.AwayFromZero);
    private static int Percent(int part, int total) => total == 0 ? 0 : Round(100.0 * part / total);

    public static string Intensity(int minutes) => minutes switch
    {
        < 150 => "light",
        < 270 => "balanced",
        < 390 => "elevated",
        _ => "high"
    };

    public static object Summarize(DateOnly weekStart, DateTimeOffset now, PlanningRules rules,
        IReadOnlyList<WorkloadTask> tasks, IReadOnlyList<WorkloadInterval> intervals,
        IReadOnlyDictionary<string, string> offeringNames)
    {
        var weekEnd = weekStart.AddDays(7);
        var days = new List<WorkloadDay>(7);
        var open = tasks.Where(task => !task.Done).ToArray();
        var subjects = new Dictionary<string, (int ClassMinutes, int TaskMinutes, HashSet<Guid> Tasks)>();
        var mixCounts = new Dictionary<string, int>();
        var mixTasks = new Dictionary<string, HashSet<Guid>>();

        void AddSubject(string? offeringId, int minutes, Guid? taskId)
        {
            if (minutes <= 0) return;
            var id = offeringId ?? "";
            if (!subjects.TryGetValue(id, out var current)) current = (0, 0, []);
            if (taskId is { } target)
            {
                current.TaskMinutes += minutes;
                current.Tasks.Add(target);
            }
            else current.ClassMinutes += minutes;
            subjects[id] = current;
        }

        void Count(string kind, Guid? taskId)
        {
            if (taskId is not { } target)
            {
                mixCounts[kind] = mixCounts.GetValueOrDefault(kind) + 1;
                return;
            }
            if (!mixTasks.TryGetValue(kind, out var ids)) mixTasks[kind] = ids = [];
            ids.Add(target);
        }

        var week = new Period(Midnight(weekStart, rules.Zone), Midnight(weekEnd, rules.Zone));
        foreach (var item in intervals)
        {
            var minutes = MinutesWithin(item.Time, week);
            if (minutes > 0) Count(item.Kind, item.TaskId);
        }

        for (var date = weekStart; date < weekEnd; date = date.AddDays(1))
        {
            var range = new Period(Midnight(date, rules.Zone), Midnight(date.AddDays(1), rules.Zone));
            var day = new WorkloadDay(date, rules.Slots(range).Sum(slot => MinutesWithin(slot, range)));
            foreach (var item in intervals)
            {
                var minutes = MinutesWithin(item.Time, range);
                day.Add(item.Kind, minutes, item.TaskId);
                if (item.Kind != "personal") AddSubject(item.OfferingId, minutes, item.TaskId);
            }
            foreach (var task in open.Where(task => task.DueDay == date && task.DueAt > now && task.RemainingMinutes > 0))
            {
                var minutes = task.RemainingMinutes!.Value;
                day.Add(task.Category, minutes, task.Id, forecast: true);
                AddSubject(task.OfferingId, minutes, task.Id);
                Count(task.Category, task.Id);
            }
            days.Add(day);
        }

        var weeklyTotalMinutes = days.Sum(day => day.TotalMin);
        var weeklyTaskMinutes = days.Sum(day => day.TaskMin);
        var personalMinutes = days.Sum(day => day.PersonalMin);
        var openTaskMinutes = open.Sum(task => task.RemainingMinutes ?? 0);
        var dayCount = days.Count(day => day.CapacityMinutes > 0 || day.TotalMin > 0);
        var dailyAverageMinutes = dayCount == 0 ? 0 : Round((double)weeklyTotalMinutes / dayCount);
        var peakDay = days.Where(day => day.TotalMin > 0).OrderByDescending(day => day.TotalMin).FirstOrDefault();
        var completedTasks = tasks.Count - open.Length;
        var relevantDate = Day(now, rules.Zone);
        var subjectTotal = subjects.Values.Sum(subject => subject.ClassMinutes + subject.TaskMinutes);
        object CategoryStats(string category, IReadOnlyList<WorkloadTask> matching)
        {
            var pending = matching.Where(task => !task.Done).ToArray();
            var pendingMinutes = pending.Sum(task => task.RemainingMinutes ?? 0);
            return new
            {
                category,
                count = matching.Count,
                pendingCount = pending.Length,
                doneCount = matching.Count - pending.Length,
                pendingMinutes,
                totalMinutes = matching.Sum(task => task.EstimatedMinutes ?? 0),
                sharePct = Percent(pendingMinutes, openTaskMinutes)
            };
        }
        var totals = new
        {
            weeklyTotalMinutes,
            classMinutes = weeklyTotalMinutes - personalMinutes - weeklyTaskMinutes,
            personalMinutes,
            weeklyTaskMinutes,
            openTaskMinutes,
            openTasksWithoutEstimate = open.Count(task => !task.EstimatedMinutes.HasValue),
            openTasksWithoutDue = open.Count(task => !task.DueAt.HasValue),
            overdueTasks = open.Count(task => task.DueAt <= now),
            completedTasks,
            totalTasks = tasks.Count,
            completionPct = Percent(completedTasks, tasks.Count),
            dailyAverageMinutes,
            dailyCapacityMinutes = days.Max(day => day.CapacityMinutes),
            maxStudyMinutesPerDay = rules.Daily,
            intensity = Intensity(dailyAverageMinutes),
            intensityScore = Math.Min(100, Percent(dailyAverageMinutes, 420)),
            peakDay
        };
        return new
        {
            asOf = now,
            timeZone = rules.Zone.Id,
            weekStartDay = weekStart,
            weekEndExclusive = weekEnd,
            totals,
            dailySeries = days,
            offerings = offeringNames.OrderBy(pair => pair.Value, StringComparer.Ordinal)
                .Select(pair => new { id = pair.Key, title = pair.Value }),
            taskCategories = Categories.Select(category =>
                CategoryStats(category, tasks.Where(task => task.Category == category).ToArray())),
            taskGroups = Categories.Select(category =>
                CategoryStats(category, tasks.Where(task => task.OfferingId is not null && task.Category == category).ToArray()))
                .Append(CategoryStats("noSubject", tasks.Where(task => task.OfferingId is null).ToArray())),
            priorities = Priorities.Select(priority =>
            {
                var matching = open.Where(task => task.Priority == priority).ToArray();
                var pendingMinutes = matching.Sum(task => task.RemainingMinutes ?? 0);
                return new { priority, count = matching.Length, pendingMinutes, sharePct = Percent(pendingMinutes, openTaskMinutes) };
            }),
            activityMix = days.SelectMany(day => day.Minutes).GroupBy(pair => pair.Key).Select(group =>
            {
                var minutes = group.Sum(pair => pair.Value);
                var count = mixCounts.GetValueOrDefault(group.Key) + (mixTasks.GetValueOrDefault(group.Key)?.Count ?? 0);
                return new { id = group.Key, minutes, count, sharePct = Percent(minutes, weeklyTotalMinutes) };
            }),
            subjectLoads = subjects.Select(pair =>
            {
                var item = pair.Value;
                var totalMinutes = item.ClassMinutes + item.TaskMinutes;
                return new
                {
                    offeringId = pair.Key,
                    subject = offeringNames.GetValueOrDefault(pair.Key) ?? "",
                    item.ClassMinutes,
                    item.TaskMinutes,
                    totalMinutes,
                    taskCount = item.Tasks.Count,
                    sharePct = Percent(totalMinutes, subjectTotal)
                };
            }).OrderByDescending(item => item.totalMinutes).ThenBy(item => item.offeringId, StringComparer.Ordinal),
            deadlineLoads = open.Where(task => task.DueDay.HasValue).GroupBy(task => task.DueDay!.Value).OrderBy(group => group.Key).Select(group =>
            {
                var due = group.Min(task => task.DueAt!.Value);
                var minutes = (int)Math.Ceiling((due - now).TotalMinutes);
                var urgency = due <= now ? "overdue" : group.Key == relevantDate ? "today" :
                    group.Key == relevantDate.AddDays(1) ? "soon" : "upcoming";
                return new
                {
                    day = group.Key,
                    nearestDueAt = due,
                    remainingMinutes = minutes,
                    urgency,
                    urgencyPct = Math.Clamp(100 - Percent(Math.Max(0, minutes), 7 * 1440), 10, 100),
                    minutes = group.Sum(task => task.RemainingMinutes ?? 0),
                    count = group.Count(),
                    highPriorityCount = group.Count(task => task.Priority == "high")
                };
            })
        };
    }
}
