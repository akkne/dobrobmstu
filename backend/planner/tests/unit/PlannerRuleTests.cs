using System.Text.Json.Nodes;
using PersonalPlanner;
using Xunit;

namespace PersonalPlanner.Tests;

public sealed class PlannerRuleTests
{
    [Fact]
    public void Due_DateOnSpringTransition_UsesNextLocalMidnight()
    {
        var fields = Input.Json(new { due = new { kind = "date", date = "2026-03-08", timeZone = "America/New_York" } });
        Assert.Equal(DateTimeOffset.Parse("2026-03-09T04:00:00Z"), Input.Due(fields));
    }

    [Fact]
    public void Reminder_MovingDeadline_ShiftsRelativeTriggerOnly()
    {
        var reminder = Input.Json(new { enabled = true, triggerKind = "relative", offsetMinutes = 90 });
        var absolute = Input.Json(new { enabled = true, triggerKind = "absolute", at = "2026-12-10T09:00:00Z" });
        var due = DateTimeOffset.Parse("2026-12-10T12:00:00Z");
        Assert.Equal(due.AddMinutes(-90), WorkFields.Trigger(reminder, due));
        Assert.Equal(due.AddDays(1).AddMinutes(-90), WorkFields.Trigger(reminder, due.AddDays(1)));
        Assert.Equal(WorkFields.Trigger(absolute, due), WorkFields.Trigger(absolute, due.AddDays(1)));
    }

    [Fact]
    public void Allocate_UsesFreeWindowsBreaksAndLocalDailyLimit()
    {
        var input = PlanningRules.Defaults();
        input["maxStudyMinutesPerDay"] = 90;
        var rules = PlanningRules.Parse(input);
        var date = DateTimeOffset.Parse("2026-12-10T09:00:00Z");
        var planner = new SlotPlanner(rules, [new(date, date.AddHours(1))], []);
        var result = planner.Allocate(new(date, date.AddHours(4)), 120, 10);
        Assert.Equal([new(date.AddHours(1), date.AddMinutes(105)), new Period(date.AddMinutes(115), date.AddMinutes(160))], result);
    }

    [Fact]
    public void Interval_AdjacentIntervals_AreFree()
    {
        var start = DateTimeOffset.Parse("2026-12-10T12:00:00Z");
        Assert.False(new Period(start, start.AddHours(1)).Intersects(new(start.AddHours(1), start.AddHours(2))));
    }
}
