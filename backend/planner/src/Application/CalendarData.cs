using System.Text.Json.Nodes;

namespace PersonalPlanner;

public sealed record CalendarData(List<JsonObject> Lessons, List<PlannerEntry> Events, List<PlannerEntry> Blocks, List<PlannerEntry> Assignments, string SchedulingStatus, string DirectoryStatus)
{
    public List<Period> Busy() => Lessons.Select(l => new Period(l.Instant("startsAt"), l.Instant("endsAt")))
        .Concat(Events.Where(e => e.Fields.Flag("busy")).Select(Interval)).Concat(Blocks.Select(Interval)).ToList();

    public static Period Interval(PlannerEntry e) => new(e.StartsAt!.Value, e.EndsAt!.Value);
}
