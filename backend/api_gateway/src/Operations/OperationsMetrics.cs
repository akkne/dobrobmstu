namespace ApiGateway.Operations;

internal sealed class OperationsMetrics(TimeProvider clock)
{
    private static readonly int[] Boundaries = [50, 100, 250, 500, 1000, 2500, 5000, 15000, 60000, 300000];
    private readonly object gate = new();
    private readonly DateTimeOffset startedAt = clock.GetUtcNow();
    private readonly Dictionary<(long Hour, string Operation, string Outcome), long[]> samples = [];
    private readonly Dictionary<string, OperationFailure> failures = [];
    private long cleanedHour;

    internal void Record(string operation, int status, string? source, double ms, string requestId)
    {
        var now = clock.GetUtcNow();
        var hour = Hour(now);
        var outcome = OperationRoutes.Outcome(status, source);
        var bucket = Array.FindIndex(Boundaries, boundary => ms <= boundary);
        lock (gate)
        {
            if (hour > cleanedHour)
            {
                cleanedHour = hour;
                foreach (var key in samples.Keys.Where(key => key.Hour < hour - 24 * 60).ToArray()) samples.Remove(key);
            }
            AddSample(operation, outcome);
            AddSample("gateway", OperationRoutes.Outcome(status, null));
            if (status >= 500) failures[operation] = new(operation, status, requestId, now);
        }

        void AddSample(string name, string result)
        {
            var key = (hour, name, result);
            if (!samples.TryGetValue(key, out var histogram))
            {
                histogram = new long[Boundaries.Length + 1];
                samples[key] = histogram;
            }
            histogram[bucket < 0 ? Boundaries.Length : bucket]++;
        }
    }

    internal OperationsWindow Read(int days)
    {
        var now = clock.GetUtcNow();
        var currentHour = Hour(now);
        var from = currentHour - 24 * days + 1;
        var previousFrom = from - 24 * days;
        lock (gate)
        {
            return new(now, FromHour(from), FromHour(previousFrom), startedAt, ReadPeriod(from, currentHour + 1),
                ReadPeriod(previousFrom, from), failures.Values.Where(x => x.At >= FromHour(from))
                    .OrderByDescending(x => x.At).ToArray());
        }
    }

    private OperationSample[] ReadPeriod(long from, long to) => samples
        .Where(x => x.Key.Hour >= from && x.Key.Hour < to)
        .GroupBy(x => (x.Key.Operation, x.Key.Outcome))
        .Select(group =>
        {
            var histogram = new long[Boundaries.Length + 1];
            foreach (var row in group)
                for (var index = 0; index < histogram.Length; index++) histogram[index] += row.Value[index];
            var count = histogram.Sum();
            var rank = (long)Math.Ceiling(count * .95);
            var running = 0L;
            var bucket = Array.FindIndex(histogram, value => (running += value) >= rank);
            return new OperationSample(group.Key.Operation, group.Key.Outcome, count,
                bucket >= 0 && bucket < Boundaries.Length ? Boundaries[bucket] : null);
        }).OrderBy(x => x.Operation).ThenBy(x => x.Outcome).ToArray();

    private static long Hour(DateTimeOffset now) => now.ToUnixTimeSeconds() / 3600;
    private static DateTimeOffset FromHour(long hour) => DateTimeOffset.FromUnixTimeSeconds(hour * 3600);
}
