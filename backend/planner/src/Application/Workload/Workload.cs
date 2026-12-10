using Microsoft.EntityFrameworkCore;

namespace PersonalPlanner;

public sealed class Workload(PlannerStore store, Preferences preferences, Calendar calendar, IOwners owners, TimeProvider clock)
{
    public async Task<object> ReadAsync(Guid user, string? date, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var saved = await preferences.GetAsync(user, ct);
        var rules = PlanningRules.Parse(saved?.Fields ?? PlanningRules.Defaults());
        var localDay = date is null ? WorkloadRules.Day(now, rules.Zone) : Input.Json(new { date }).Date("date");
        var weekStart = localDay.AddDays(-(((int)localDay.DayOfWeek + 6) % 7));
        var range = new Period(WorkloadRules.Midnight(weekStart, rules.Zone), WorkloadRules.Midnight(weekStart.AddDays(7), rules.Zone));
        var data = await calendar.LoadAsync(user, range, false, ct);
        var personal = await store.Active(Types.Task).Where(entry => entry.OwnerId == user).ToListAsync(ct);
        var assignmentIds = data.Assignments.Select(entry => entry.Id).ToArray();
        var progress = await store.Active(Types.Progress).Where(entry => entry.OwnerId == user && assignmentIds.Contains(entry.TargetId!.Value))
            .ToDictionaryAsync(entry => entry.TargetId!.Value, ct);
        var entries = personal.Concat(data.Assignments).ToArray();
        var targetIds = entries.Select(entry => entry.Id).ToArray();
        var blocks = await store.Active(Types.Block).Where(entry => entry.OwnerId == user && targetIds.Contains(entry.TargetId!.Value)).ToListAsync(ct);
        var byTarget = blocks.ToLookup(entry => entry.TargetId!.Value);
        var names = await owners.OfferingNamesAsync(ct);
        var lessonOfferings = data.Lessons.ToDictionary(lesson => lesson.Text("id"),
            lesson => KnownOffering((string?)lesson["offeringId"], names));
        var tasks = entries.Select(entry =>
        {
            var fields = entry.Fields;
            var state = entry.Kind == Types.Assignment ? progress.GetValueOrDefault(entry.Id)?.Fields ?? WorkItems.DefaultProgress() : fields;
            var due = entry.DueAt;
            var dateOnly = (string?)fields["due"]?["kind"] == "date";
            DateOnly? dueDay = due.HasValue ? WorkloadRules.Day(dateOnly ? due.Value.AddTicks(-1) : due.Value, rules.Zone) : null;
            var estimate = (int?)state["estimatedMinutes"];
            var allocated = byTarget[entry.Id].Sum(block => AllocatedMinutes(block, now, due));
            var offering = KnownOffering((string?)fields["offeringId"], names);
            if (offering is null && (string?)fields["lessonId"] is { } lessonId)
                offering = lessonOfferings.GetValueOrDefault(lessonId);
            return new WorkloadTask(entry.Id, (string?)fields["category"] ?? "other",
                (string?)(state["personalPriority"] ?? state["priority"]) ?? "normal", state.Text("status") == "done",
                estimate, estimate.HasValue ? Math.Max(0, estimate.Value - allocated) : null, dueDay, due, offering);
        }).ToArray();
        var taskMap = tasks.ToDictionary(task => task.Id);
        var intervals = new List<WorkloadInterval>();
        foreach (var lesson in data.Lessons)
        {
            var kind = (string?)lesson["deliveryMode"] == "online" ? "online" : (string?)lesson["lessonKind"] switch
            {
                "lecture" => "lecture",
                "seminar" => "seminar",
                "practice" => "practice",
                _ => "unknown"
            };
            intervals.Add(new(kind, new(lesson.Instant("startsAt"), lesson.Instant("endsAt")), OfferingId: lessonOfferings[lesson.Text("id")]));
        }
        foreach (var entry in data.Events)
        {
            var fields = entry.Fields;
            if (fields.Flag("busy") && fields.Object("interval").Text("kind") == "timed")
                intervals.Add(new("personal", CalendarData.Interval(entry)));
        }
        foreach (var entry in data.Blocks)
        {
            var task = taskMap[entry.TargetId!.Value];
            intervals.Add(new(task.Category, CalendarData.Interval(entry), task.Id, task.OfferingId));
        }
        return WorkloadRules.Summarize(weekStart, now, rules, tasks, intervals, names);
    }

    private static string? KnownOffering(string? id, IReadOnlyDictionary<string, string> names) =>
        id is not null && names.ContainsKey(id) ? id : null;

    private static int AllocatedMinutes(PlannerEntry block, DateTimeOffset now, DateTimeOffset? due)
    {
        var period = CalendarData.Interval(block);
        return (string?)block.Fields["status"] == "done" ? WorkloadRules.MinutesWithin(period, period) :
            WorkloadRules.MinutesWithin(period, new(now, due ?? DateTimeOffset.MaxValue));
    }
}
