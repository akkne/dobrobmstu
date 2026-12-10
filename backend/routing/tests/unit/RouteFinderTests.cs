using Routing.Domain;
using Xunit;

namespace Routing.Tests;

public sealed class RouteFinderTests
{
    [Fact]
    public void Find_WhenShortcutsAreUnverifiedOrHaveStairs_StepFreeUsesAllowedLift()
    {
        var map = Guid.NewGuid();
        var from = Guid.NewGuid();
        var to = Guid.NewGuid();
        var lift = Guid.NewGuid();
        var start = Guid.NewGuid();
        var end = Guid.NewGuid();
        var data = RoutingData.Empty with
        {
            Nodes = [new(from, map, "door", 0, 0, Guid.Empty, null),
                new(to, map, "door", 5, 5, Guid.Empty, null), new(lift, map, "elevator", 3, 3, Guid.Empty, "lift")],
            PlaceNodes = [new(start, from), new(end, to)],
            Edges = [Edge(from, to, "stairs", 2, "allowed", "no"), Edge(from, to, "walk", 1, "closed", "yes"),
                Edge(from, to, "walk", 1, "allowed", "unknown"), Edge(from, lift, "walk", 3, "allowed", "yes"),
                Edge(lift, to, "elevator", 3, "allowed", "yes")]
        };
        Assert.Equal(1, RouteFinder.Find(data, start, end, false)!.Edges.Sum(edge => edge.DurationS));
        Assert.Equal(["walk", "elevator"], RouteFinder.Find(data, start, end, true)!.Edges.Select(edge => edge.Mode));
        Assert.Null(RouteFinder.Find(data, end, start, false));
    }

    private static RouteEdge Edge(Guid from, Guid to, string mode, int duration, string access, string stepFree) =>
        new(Guid.NewGuid(), from, to, mode, duration, duration, access, stepFree, Guid.Empty, null);
}
