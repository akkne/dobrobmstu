using System.Security.Cryptography;

namespace ApiGateway.Operations;

internal sealed class PortalActivity(TimeProvider clock)
{
    internal static readonly string[] Sections = ["portal", "schedule", "calls", "assistant", "support", "news"];
    private const int Capacity = 50_000;
    private readonly byte[] key = RandomNumberGenerator.GetBytes(32);
    private readonly Dictionary<string, ActivityVisits> accounts = [];
    private readonly object gate = new();
    private readonly DateTimeOffset startedAt = clock.GetUtcNow();
    private int cleanedDay;
    private int? lastDropped;

    internal void Record(PortalActor actor, int section)
    {
        var day = Day(clock.GetUtcNow());
        var identity = Convert.ToHexString(HMACSHA256.HashData(key, actor.Id.ToByteArray()));
        lock (gate)
        {
            if (cleanedDay != day)
            {
                foreach (var name in accounts.Where(x => x.Value.Day < day - 59).Select(x => x.Key).ToArray())
                    accounts.Remove(name);
                cleanedDay = day;
            }
            if (!accounts.TryGetValue(identity, out var visits))
            {
                if (accounts.Count >= Capacity)
                {
                    lastDropped = day;
                    return;
                }
                visits = new(actor.Role, day, new ulong[Sections.Length]);
                accounts[identity] = visits;
            }
            visits.Advance(day);
            visits.Role = actor.Role;
            visits.Sections[0] |= 1;
            visits.Sections[section] |= 1;
        }
    }

    internal object Read()
    {
        var now = clock.GetUtcNow();
        var day = Day(now);
        lock (gate)
        {
            return new
            {
                updatedAt = now,
                coverageFrom = startedAt,
                limited = lastDropped >= day - 59,
                week = Count(7),
                month = Count(30)
            };
        }

        ActivityCount[] Count(int days)
        {
            var mask = (1UL << days) - 1;
            var tallies = new Dictionary<(string Role, int Section), (int Current, int Previous)>();
            foreach (var visits in accounts.Values)
            {
                if (day - visits.Day >= 60) continue;
                for (var index = 0; index < Sections.Length; index++)
                {
                    var history = visits.Sections[index] << Math.Max(0, day - visits.Day);
                    var current = (history & mask) != 0;
                    var previous = ((history >> days) & mask) != 0;
                    if (!current && !previous) continue;
                    var coordinate = (visits.Role, index);
                    var tally = tallies.GetValueOrDefault(coordinate);
                    tallies[coordinate] = (tally.Current + (current ? 1 : 0), tally.Previous + (previous ? 1 : 0));
                }
            }
            return tallies.Select(x => new ActivityCount(x.Key.Role, Sections[x.Key.Section], x.Value.Current, x.Value.Previous))
                .OrderBy(x => x.Role).ThenBy(x => x.Section).ToArray();
        }
    }

    private static int Day(DateTimeOffset time) => (int)(time.ToUnixTimeSeconds() / 86400);
}
