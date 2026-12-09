using Scheduling.Domain;
using Xunit;

namespace Scheduling.Tests;

public sealed class IntervalTests
{
    [Fact]
    public void Overlaps_AdjacentAllowed_OneMinuteCollisionDetected()
    {
        var time = Interval.Create(Interval.Parse("2026-12-10T10:00:00+03:00"), Interval.Parse("2026-12-10T11:00:00+03:00"));
        Assert.Equal(7, time.Start.Hour);
        Assert.False(time.Overlaps(new(time.End, time.End.AddHours(1))));
        Assert.True(time.Overlaps(new(time.End.AddMinutes(-1), time.End.AddHours(1))));
    }

    [Theory]
    [InlineData("2026-12-10")]
    [InlineData("2026-12-10T10:00:00")]
    [InlineData("2026-12-10T10:00:00.1234567Z")]
    [InlineData("2026-02-31T10:00:00Z")]
    public void Parse_InvalidInstant_Rejects(string input) => Assert.Throws<Fault>(() => Interval.Parse(input));

    [Theory]
    [InlineData(-1)]
    [InlineData(0)]
    [InlineData(25)]
    public void Create_InvalidDuration_Rejects(int hours)
    {
        var start = DateTimeOffset.UnixEpoch;
        Assert.Throws<Fault>(() => Interval.Create(start, start.AddHours(hours)));
    }
}
